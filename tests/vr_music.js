'use strict';
// On a computer: node tests/vr_music.js. No SDK, network service or vehicle required.
const assert=require('assert'),path=require('path'),fs=require('fs'),os=require('os');
const {Player,newer}=require('../apps/vr_music/player');
const {Remote}=require('../apps/vr_music/remote');
const {openMedia}=require('../apps/vr_music/audio');
const src=require('../apps/vr_music/sources');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'music-test-'));
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function testAudio(){
    const used={sourceID:7,sinkID:42,mainConnectionID:21,connectionState:'CS_CONNECTED'};
    const calls=[];
    let connections=[used];
    const sig={
        proxy:async()=>({getValue:async()=> 'PLAYER_STATE_PLAY'}),
        onAvailable:async(p,cb)=>cb(true),
        call:async(p,m,a)=>{
            calls.push(m);
            if(m==='getListMainSources')return [{name:'OAPGenericMedia',sourceID:7}];
            if(m==='getListMainSinks')return [{name:'MediaSink_Front',sinkID:42}];
            if(m==='getListMainConnections')return connections;
            if(m==='connect'){connections=[used];return used;}
            if(m==='disconnect')assert.strictEqual(a.mainConnectionID,21);
            return {};
        }
    };
    await assert.rejects(openMedia(sig,()=>{},{scale:0}),/busy/);
    assert(!calls.includes('disconnect')&&!calls.includes('connect'));
    connections=[];
    const audio=await openMedia(sig,()=>{},{scale:0});
    assert((await audio.play('local.flac')).playing);
    await audio.close();assert.strictEqual(calls.filter(c=>c==='disconnect').length,1);
}
async function run(){
    assert.strictEqual(src.library.filter(t=>t.kind==='catalog').length,79);
    assert.strictEqual(new Set(src.library.map(t=>t.id)).size,src.library.length);
    assert(newer('0.10.1','0.9.9'));assert(!newer('0.2.1','0.2.1'));
    fs.writeFileSync(path.join(dir,'Test - Live.flac'),'mock');
    fs.symlinkSync(dir,path.join(dir,'loop'));
    const disk=await src.scan([dir]);assert.strictEqual(disk.length,1);assert.strictEqual(disk[0].artist,'Test');
    let played=[],checks=0;
    const media={problem:async()=>'',button:async()=>{},close:async()=>{},
        play:async file=>{played.push(file);return {playing:true};},
        get:async k=>k==='playerState'?'"PLAYER_STATE_STOP"':'{"elapsed":9800,"total":10000}'};
    const io=Object.assign({},src,{dispose:()=>{},latest:async()=>{checks++;return '0.1.1';},
        prepare:async t=>{await sleep(8);return t.id;}});
    const p=new Player(dir,async()=>media,'0.1.0',io);
    const rows=p.list('catalog');
    await p.check(false);await p.check(false);assert.strictEqual(checks,1);assert.strictEqual(p.state().update,'0.1.1');
    await p.check(true);assert.strictEqual(checks,2);
    p.action('play',rows[0].id,'catalog');const old=p.rev;
    await sleep(1);p.action('play',rows[1].id,'catalog');
    assert(!p.action('next',null,null,old));
    await p.serial;
    assert.deepStrictEqual(played,[rows[1].id]);
    await p.tick();await p.serial;assert.strictEqual(p.current().id,rows[2].id);
    p.action('like');p.action('mix',rows[2].id);await p.serial;
    assert.strictEqual(p.queue[0].id,rows[2].id);
    assert.strictEqual(new Set(p.queue).size,p.queue.length);
    assert(!p.queue.some(t=>t.kind==='radio'));
    p.action('toggle');await p.serial;assert.strictEqual(p.phase,'paused');
    p.action('toggle');await p.serial;assert.strictEqual(p.phase,'playing');
    await p.close();
    const second=new Player(dir,async()=>media,'0.1.0',io);
    assert(second.prefs.likes.includes(rows[2].id));assert.strictEqual(second.phase,'idle');
    const r=new Remote(second,dir);
    try{
        await r.listen('127.0.0.1',0);
        const endpoint='http://'+r.address;
        const post=(op,body,key)=>fetch(endpoint+'/'+op,{method:'POST',headers:{'X-Music':'1','X-Player':key||''},body:JSON.stringify(body)});
        assert.strictEqual((await post('state',{})).status,401);
        const code=r.create().split('=')[1];
        const key=(await (await post('pair',{code})).json()).key;
        assert.strictEqual((await post('pair',{code})).status,401);
        assert.strictEqual((await post('state',{},key)).status,200);
        assert.strictEqual(new Remote(second,dir).keys.length,1);
        r.forget();assert.strictEqual((await post('state',{},key)).status,401);
    }finally{r.close();await second.close();}
    await testAudio();
    console.log('OK: audio ownership, playback, queue, USB, profiles, QR and update schedule');
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
