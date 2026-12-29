'use strict';
// Run with Node 20+. All files, track sources and the media service are simulated.
const assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const {test}=require('node:test');
const {Player}=require('../apps/vr_music/player');
const {Remote}=require('../apps/vr_music/remote');
function gate(){
    let release;
    const wait=new Promise(resolve=>{release=resolve;});
    return {wait,release};
}
const song={id:'a',kind:'catalog',codec:'FLAC',title:'Song',artist:'Test',ms:90000};
function fixture(t,opts={}){
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'vr-music-'));
    const media={problem:async()=>'',play:async()=>({playing:true}),button:async()=>{},close:async()=>{},seek:async()=>{}};
    const io=Object.assign({library:[{...song},{...song,id:'b',title:'Two'}],dispose:()=>{},prepare:async s=>s.id},opts);
    const p=new Player(dir,async()=>media,'0.2.2',io);
    t.after(async()=>{await p.close();fs.rmSync(dir,{recursive:true,force:true});});
    return {p,dir,media};
}
async function connect(t,player,dir){
    const r=new Remote(player,dir);
    await r.listen('127.0.0.1',0);
    t.after(()=>r.close());
    let key='';
    const post=(route,body)=>fetch('http://'+r.address+'/'+route,{method:'POST',
        headers:{'X-Music':'1','X-Player':key},body:JSON.stringify(body)});
    key=(await (await post('pair',{code:r.create().split('=')[1]})).json()).key;
    return body=>post('action',body);
}
test('either phone can see and cancel a pause before loading finishes',async t=>{
    const g=gate(),{p}=fixture(t,{prepare:()=>g.wait});
    p.action('play','a','catalog');
    const before=p.state();
    assert(p.action('pause',before.id,null,before.rev,null,before.playId));
    const atPause=p.state();
    assert(p.action('resume',before.id,null,atPause.rev,null,atPause.playId));
    const after=p.state();
    g.release('a');await p.serial;
    assert.deepEqual([atPause.pendingPause,after.pendingPause,p.phase],[true,false,'playing']);
});
test('stale phone gets current state without pausing the new song',async t=>{
    const {p,dir}=fixture(t),post=await connect(t,p,dir);
    p.action('play','a','catalog');await p.serial;
    const s=p.state();
    p.action('next');await p.serial;
    const r=await post({op:'pause',id:s.id,playId:s.playId,rev:s.rev,lib:s.lib});
    assert.equal(r.status,409);
    assert.equal((await r.json()).state.id,'b');
    assert.equal(p.phase,'playing');
});
test('a stale queue row cannot restart music after Stop',async t=>{
    const {p}=fixture(t);
    p.action('play','a','catalog');await p.serial;
    const s=p.state();p.stop();await p.serial;
    assert.equal(p.action('play','b','queue',s.rev),false);
    assert.equal(p.phase,'idle');
});
for(const command of ['like','pause','stop','next']){
    test('upload during '+command,async t=>{
        const g=gate(),removed=[];
        const {p}=fixture(t,{prepare:async s=>s.kind==='phone'?g.wait:s.id,dispose:f=>removed.push(f)});
        p.action('play','a','catalog');await p.serial;
        const sending=p.upload({headers:{'content-length':'100'}},'Track.flac',()=>true);
        assert(p.action(command,'a',null,p.rev,null,p.generation));
        g.release('new-file');
        if(command==='like'){
            await sending;await p.serial;
            assert.equal(p.current().file,'new-file');
            assert(p.prefs.likes.includes('a'));
        }else{
            await assert.rejects(sending,/changed/);
            assert(removed.includes('new-file'));
        }
    });
}
test('search fallback does not overwrite a local catalog entry or its favorite',async t=>{
    const remote={...song,id:'net-x',codec:'MP3',kind:'online'};
    const {p}=fixture(t,{find:async()=>[remote],prepare:async s=>{if(s.codec==='FLAC')throw Error('format');return s.id;}});
    const result=await p.search('A','Test','any');
    assert(p.choose('A',result.key,'a'));await p.serial;
    assert.equal(p.current().codec,'MP3');
    assert.equal(p.list('catalog').length,2);
    assert.equal(p.state(true).activeTrack.codec,'MP3');
    assert(p.action('like','a'));
    assert.equal(p.prefs.saved.length,0);
    const next=await p.search('B','Test','any');
    assert(p.choose('B',next.key,'b'));await p.serial;
    assert.equal(p.list('likes')[0].kind,'catalog');
});
test('a full phone taste profile can start a wave',async t=>{
    const {p,dir}=fixture(t),post=await connect(t,p,dir);
    const ids=Array.from({length:70},(_,i)=>'net-'+i.toString(16).padStart(24,'0'));
    const votes={op:'mix',rev:1,playId:1,mode:'catalog',lib:1,liked:ids.slice(0,50),skipped:ids.slice(50)};
    assert(Buffer.byteLength(JSON.stringify(votes))>2048);
    assert.equal((await post(votes)).status,200);
    await p.serial;assert.equal(p.phase,'playing');
});
test('search results survive another phone making 40 queries',async t=>{
    const {p}=fixture(t,{find:async()=>[]});
    const result=await p.search('A','Test','any');
    for(let i=0;i<40;i++)await p.search('B','Test','any');
    assert(p.choose('A',result.key,'a'));await p.serial;
    assert.equal(p.searches.size,3);
});
test('a favorite or a pause leaves the open queue usable, but Stop invalidates it',async t=>{
    const {p}=fixture(t);
    p.action('play','a','catalog');await p.serial;
    const s=p.state();
    p.action('like','a');p.action('toggle');await p.serial;
    assert(p.action('play','b','queue',s.rev,null,s.playId));
    await p.serial;
    assert.equal(p.current().id,'b');
    const beforeStop=p.state();
    p.stop();await p.serial;
    assert(!p.action('play','a','queue',beforeStop.rev,null,beforeStop.playId));
});
test('upload begun on pause completes if the player stays paused',async t=>{
    const g=gate(),{p}=fixture(t,{prepare:async s=>s.kind==='phone'?g.wait:s.id});
    p.action('play','a','catalog');await p.serial;
    p.action('toggle');await p.serial;
    const sending=p.upload({headers:{'content-length':'100'}},'Track.flac',()=>true);
    await p.tick();g.release('new-file');await sending;await p.serial;
    assert.equal(p.current().file,'new-file');
});
test('stopping a loading track cancels a simultaneous upload',async t=>{
    const g=gate(),{p}=fixture(t,{prepare:async s=>g.wait});
    p.action('play','a','catalog');
    const sending=p.upload({headers:{'content-length':'100'}},'Track.flac',()=>true);
    p.action('toggle');g.release('file');
    await assert.rejects(sending,/changed/);await p.serial;
    assert.equal(p.phase,'idle');
});
