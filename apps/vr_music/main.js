'use strict';
const {Player,read,write}=require('./player');
const {Remote,interfaces}=require('./remote');
const {openMedia}=require('./audio');
const view=require('./view');
async function start(ctx){
    const ui=ctx.ui, on=(id,fn)=>ui.onClick(id,fn);
    const p=new Player(ctx.dataDir,()=>openMedia(ctx.signals,()=>{}),ctx.spec.version);
    const remote=new Remote(p,ctx.dataDir);
    let selected=read(ctx.dataDir,'network.json',''),notice='',asked=0,closed=false,connecting=false;
    let mode='catalog',list=[],offset=0,caption='',last='',lastQR='',lastButton='';
    async function network(cycle){
        if(connecting||closed)return;
        const all=interfaces();
        const host=cycle?all[(all.indexOf(selected)+1)%all.length]:all.indexOf(selected)>=0?selected:all[0];
        if(!host){remote.close();return;}
        if(remote.address===host+':'+remote.port)return;
        selected=host;
        connecting=true;
        try{
            await remote.listen(host);
            if(closed)remote.close();
            else if(cycle)write(ctx.dataDir,'network.json',host);
        }catch(e){notice='Wi-Fi недоступен';}
        finally{connecting=false;}
    }
    function menu(){
        const t=p.current();
        ui.text('FAV',t&&p.prefs.likes.indexOf(t.id)>=0?'Убрать из избранного':'В избранное');
        ui.text('VERSION',notice||p.checkText||(p.prefs.update?'Обновить в Store · '+p.prefs.update:'Версия '+p.version));
        ui.open('MUSIC');
    }
    function redraw(){
        ui.text('CAPTION',caption+'   ·   '+(list.length?(offset+1)+'–'+Math.min(offset+8,list.length)+' / '+list.length:'Пока пусто'));
        for(let i=0;i<8;i++){
            const t=list[i+offset];
            if(t)ui.text('S'+i,t.title+'   ·   '+t.artist+'   ·   '+t.codec);
            ui.visible('S'+i,!!t);
        }
        ui.visible('EARLIER',offset>0);ui.visible('MORE',offset+8<list.length);
    }
    async function browse(which,label){
        const rows=p.list(which);
        mode=which;caption=label;list=rows.slice();offset=0;
        redraw();await ui.open('LIST');
    }
    on('LIB',menu);
    on('PLAY',()=>p.action('toggle'));
    on('NEXT',()=>p.action('next'));
    on('PREV',()=>p.action('prev'));
    on('MIX',()=>{p.action('mix');ui.open('MAIN');});
    on('BY_SONG',()=>{
        const t=p.current();
        if(!t||!p.action('mix',t.id)){ui.text('VERSION','Сначала выберите трек');return;}
        ui.open('MAIN');
    });
    on('FAV',()=>{
        if(p.action('like'))menu();else ui.text('VERSION','Выберите запись каталога, USB или радио');
    });
    const lists={FAV_LIST:['likes','Избранное'],CAT:['catalog','Каталог FLAC'],AIR:['radio','Радио'],
        DRIVE:['drive','В дорогу'],ENERGY:['energy','Бодро'],NIGHT:['night','Вечер'],FOCUS:['focus','Для фона'],
        LINE:['queue','Очередь'],ARTIST:['artist','Исполнитель'],ALBUM:['album','Альбом']};
    Object.keys(lists).forEach(k=>on(k,()=>browse(lists[k][0],lists[k][1])));
    on('DISK',async()=>{ui.text('VERSION','Ищу записи…');await p.scan();await browse('usb','USB');});
    on('MORE',()=>{if(offset+8<list.length){offset+=8;redraw();}});
    on('EARLIER',()=>{offset=Math.max(0,offset-8);redraw();});
    on('BACK',menu);
    for(let i=0;i<8;i++)on('S'+i,()=>{
        const t=list[i+offset];if(!t)return;
        if(p.action('play',t.id,mode))ui.open('MAIN');else ui.text('CAPTION','Список изменился. Откройте его заново.');
    });
    on('VERS',async()=>{
        ui.text('VERSION','Проверяю…');await p.check(true);ui.text('VERSION',p.checkText||'Проверка в фоне');
    });
    on('STOP',()=>{p.stop();ui.open('MAIN');});
    on('PAIR',async()=>{asked=0;await network(false);remote.create();await ui.open('PHONE');});
    on('ADD',async()=>{asked=0;await network(false);remote.create();});
    on('NET',async()=>{asked=0;await network(true);remote.create();});
    on('CLEAR',()=>{
        remote.code='';
        if(asked>Date.now()){remote.forget();asked=0;}else asked=Date.now()+7000;
    });
    on('DONE',()=>{remote.code='';ui.open('MAIN');});
    ui.onVisible((name,visible)=>{
        if(name==='PHONE'&&!visible)remote.code='';
        if(name==='PHONE')lastQR='';
        if(name==='MAIN')last='';
    });
    ctx.onLayout(()=>{last=lastQR='';});
    ctx.loop('MAIN',2,async()=>{
        const play=p.phase==='playing'?'Пауза':p.phase==='loading'?'Стоп':'Старт';
        if(lastButton!==play){lastButton=play;ui.text('PLAY',play);}
        const key=[p.rev,p.phase,p.percent,Math.floor(p.position/1000),p.error,p.prefs.update,remote.count()].join('|');
        if(key===last)return;
        last=key;await ui.image('MAIN_GFX',view.player(ctx.canvas(1600,520),p,remote.count()));
    });
    ctx.loop('PHONE',2,async()=>{
        const confirm=asked>Date.now();
        const key=[remote.address,remote.link(),remote.keys.length,remote.count(),confirm].join('|');
        if(lastQR===key)return;
        lastQR=key;
        await ui.image('PHONE_GFX',view.pairing(ctx.canvas(1600,520),remote,confirm));
    });
    const poll=setInterval(()=>p.tick().catch(()=>{}),950);
    const wifi=setInterval(()=>network(false).catch(()=>{}),12000);
    const daily=setInterval(()=>p.check(false),3600000);
    network(false).catch(()=>{});
    p.check(false);
    ctx.app.on('shutdown',()=>{
        closed=true;clearInterval(poll);clearInterval(wifi);clearInterval(daily);
        remote.close();p.close().catch(()=>{});
    });
}
require('./kit/mgu').run({start});
