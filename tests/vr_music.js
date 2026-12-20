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
async function testSearch(){
    const index=require('../apps/vr_music/discovery');
    const online=require('../apps/vr_music/online');
    const data={metadata:{identifier:'demo',creator:'Guf'},files:[
        {title:'Пример',name:'Test.flac',size:42000000,length:191},
        {title:'Пример',name:'Test.mp3',size:4000000,length:192},
        {title:'Похоже',name:'Other.mp3',private:true,size:4000000,length:192}
    ]};
    const rows=online.parse('demo',data);
    assert.strictEqual(rows.length,2);
    assert.strictEqual(online.parse('other',data).length,0);
    data.metadata['access-restricted-item']='true';
    assert.strictEqual(online.parse('demo',data).length,0);
    const resolver={docs:async()=>[{key:'only',artist:'Guf'}],release:async()=>rows};
    const prepared=[],seeks=[];
    const media={problem:async()=>'',button:async()=>{},close:async()=>{},
        play:async()=>({playing:true}),seek:async ms=>seeks.push(ms)};
    let rejectFlac=true;
    const io={library:[],dispose:()=>{},prepare:async t=>{
        prepared.push(t.codec);
        if(rejectFlac&&t.codec==='FLAC')throw Error('source');
        return t.id;
    },find:async(q,formats,alive)=>{
        if(q==='offline')throw Error('source');
        if(q==='Guf')await sleep(30);
        return index.find(q,resolver,{formats,alive});
    }};
    const p=new Player(dir,async()=>media,'0.2.1',io);
    const slow=p.search('A','Guf','any');
    const hit=await p.search('A','Гуф','any');
    assert.strictEqual(await slow,null);
    assert.strictEqual(hit.tracks.length,1);
    assert(!JSON.stringify(hit).includes('https:'));
    const id=hit.tracks[0].id;
    assert(!p.choose('B',hit.key,id));
    assert(p.choose('A',hit.key,id));await p.serial;
    assert.deepStrictEqual(prepared,['FLAC','MP3']);
    assert.strictEqual(p.current().codec,'MP3');
    const old=p.state();
    const strict=await p.search('B','Гуф','FLAC');
    assert(p.choose('B',strict.key,id));await p.serial;
    assert.strictEqual(p.phase,'error');
    assert.deepStrictEqual(prepared,['FLAC','MP3','FLAC']);
    rejectFlac=false;
    assert(p.choose('B',strict.key,id));await p.serial;
    assert(!p.action('pause',id,null,old.rev,null,old.playId));
    assert(p.action('like',id));
    p.position=12000;
    assert(p.action('quality',null,'MP3'));
    const changing=p.state();
    assert(p.action('pause',changing.id,null,changing.rev,null,changing.playId));await p.serial;
    assert.strictEqual(p.phase,'paused');
    assert.strictEqual(p.current().codec,'MP3');
    assert(p.prefs.likes.includes(p.current().id));
    assert.strictEqual(p.list('artist').length,1);
    rejectFlac=true;
    assert(p.action('quality',null,'FLAC'));await p.serial;
    assert.strictEqual(p.current().codec,'MP3');assert.strictEqual(p.phase,'paused');
    rejectFlac=false;
    assert(p.action('quality',null,'FLAC'));await p.serial;
    assert.strictEqual(p.phase,'paused');assert.deepStrictEqual(seeks,[12000,12000,12000]);
    assert(p.action('like',id));
    assert(p.action('play',id,'queue'));await p.serial;
    assert((await p.search('B','offline','any')).offline);
    assert.strictEqual(p.current().codec,'FLAC');
    const waiting=await p.search('A','Гуф','any');
    for(let i=0;i<25;i++)await p.search('B','Гуф','any');
    const rejected=[];
    media.play=async key=>{rejected.push(key);return {playing:key!==id};};
    assert(p.choose('A',waiting.key,id));await p.serial;
    assert.strictEqual(p.phase,'playing');
    assert.strictEqual(p.current().codec,'MP3');
    assert.strictEqual(rejected.length,2);
    assert.strictEqual(p.current().id,id);
    await p.close();
}

async function run(){
    await testSearch();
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
