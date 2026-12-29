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
    let queuePlayId,mode='catalog',list=[],offset=0,caption='',last='',lastQR='',lastButton='';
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
    let text='',language=0,subset='',format='any',ticket=0,batch='';
    const letters=['АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ','ABCDEFGHIJKLMNOPQRSTUVWXYZ','0123456789'];
    const formats=['any','FLAC','MP3'];
    function keys(){
        return subset?subset.split(''):letters[language].match(/.{1,6}/g);
    }
    function keyboard(){
        ticket++;
        ui.text('QUERY',text||'Исполнитель, трек или альбом');
        ui.text('FIND','Найти');
        ui.text('LANG',['АБВ','ABC','123'][language]+'   ·   Сменить язык');
        ui.text('FORMAT','Качество   ·   '+(format==='any'?'Авто':format));
        const group=keys();
        for(let i=0;i<6;i++){
            ui.text('K'+i,(group[i]||'').split('').join('   '));
            ui.visible('K'+i,!!group[i]);
        }
        ui.text('ERASE',subset?'К буквам':'Удалить букву');
    }
    on('SEARCH',()=>{subset='';keyboard();ui.open('SEARCHPAGE');});
    on('LANG',()=>{language=(language+1)%letters.length;subset='';keyboard();});
    on('SPACE',()=>{if(text&&text.length<100&&!text.endsWith(' '))text+=' ';subset='';keyboard();});
    on('ERASE',()=>{if(!subset)text=text.slice(0,-1);subset='';keyboard();});
    on('RESETQ',()=>{text=subset='';keyboard();});
    on('FORMAT',()=>{format=formats[(formats.indexOf(format)+1)%formats.length];keyboard();});
    for(let i=0;i<6;i++)on('K'+i,()=>{
        const ch=keys()[i];
        if(!ch)return;
        if(subset){if(text.length<100)text+=ch;subset='';}
        else subset=ch;
        keyboard();
    });
    on('FIND',async()=>{
        if(text.trim().length<2){ui.text('FIND','Введите хотя бы две буквы');return;}
        const seq=++ticket;
        ui.text('FIND','Ищу…');
        try{
            const result=await p.search('car',text.trim(),format);
            if(closed||seq!==ticket||!result)return;
            if(!result.tracks.length){ui.text('FIND',result.offline?'Нет связи. Повторить':'Нет записей. Измените запрос');return;}
            mode='search';caption=text;list=result.tracks;batch=result.key;offset=0;
            ui.text('FIND','Найти');redraw();await ui.open('LIST');
        }catch(e){if(seq===ticket)ui.text('FIND','Поиск недоступен. Повторить');}
    });
    function quality(){
        const t=p.current(),other=t&&p.state(false).formats.find(c=>c!==t.codec);
        ui.visible('QUALITY',!!other);
        if(other)ui.text('QUALITY','Качество   ·   '+t.codec+' → '+other);
        return other;
    }
    on('QUALITY',()=>{
        const other=quality();
        if(other&&p.action('quality',null,other))ui.open('MAIN');
        else ui.text('VERSION','Подождите, пока откроется запись');
    });
    function menu(){
        quality();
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
        queuePlayId=which==='queue'?p.generation:undefined;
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
        if(mode==='search'?p.choose('car',batch,t.id):p.action('play',t.id,mode,null,null,queuePlayId))ui.open('MAIN');else ui.text('CAPTION','Список изменился. Откройте его заново.');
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
        if(name==='SEARCHPAGE'&&!visible)ticket++;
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
