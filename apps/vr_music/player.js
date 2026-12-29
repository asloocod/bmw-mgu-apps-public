'use strict';
const fs=require('fs'), path=require('path'), crypto=require('crypto');
const src=require('./sources');
const discovery=require('./discovery'),online=require('./online');
function safe(t){
    return {id:t.id,title:t.title,artist:t.artist,album:t.album,codec:t.codec,kind:t.kind,hz:t.hz,bits:t.bits,ms:t.ms,mood:t.mood};
}
function copies(t){return [t].concat(t.copies||[]);}
function version(t,codec){
    const rows=copies(t),pick=rows.find(r=>r.codec===codec);
    if(!pick)return null;
    return Object.assign({},pick,{copies:rows.filter(r=>r!==pick).map(r=>Object.assign({},r,{copies:undefined}))});
}
const day=86400000;
function read(dir,name,fallback){
    try{return JSON.parse(fs.readFileSync(path.join(dir,name),'utf8'));}catch(e){return fallback;}
}
function write(dir,name,value){
    const file=path.join(dir,name);
    fs.writeFileSync(file+'.tmp',JSON.stringify(value),{mode:0o600});
    fs.renameSync(file+'.tmp',file);
}
function newer(a,b){
    const parts=s=>s.split('.').map(Number);
    const l=parts(a),r=parts(b);
    for(let i=0;i<3;i++)if(l[i]!==r[i])return l[i]>r[i];
    return false;
}
const messages={
    busy:'Аудиоканал занят. Закройте другой плеер.',
    space:'Мало места для буфера',usb:'Подключите USB и обновите список',
    format:'Не удалось прочитать аудио',audio:'Плеер BMW не принял запись',
    source:'Источник недоступен',timeout:'Источник долго не отвечает'
};
class Player {
    constructor(dir,open,version,io){
        this.dir=dir; this.open=open; this.io=io||src; this.version=version;
        this.prefs=read(dir,'music.json',{likes:[],played:{},skips:{}});
        this.tracks=this.io.library.slice(); this.queue=[]; this.index=0; this.rev=1; this.libraryRev=1;
        this.phase='idle';this.position=0;this.total=0;this.error='';this.label='Моя волна';
        this.searches=new Map();this.requests=new Map();this.strict=false;
        for(const t of this.prefs.saved||[]){
            if(t.kind==='online'&&this.prefs.likes.includes(t.id)&&!this.tracks.some(r=>r.id===t.id))this.tracks.push(t);
        }
        this.serial=Promise.resolve();this.generation=0; this.file=null; this.job=null;this.liveFailures=0;
    }
    save(){try{write(this.dir,'music.json',this.prefs);}catch(e){this.error='Не удалось сохранить настройки';}}
    async check(manual){
        const now=Date.now(),age=now-this.prefs.checked;
        if(this.checking||(!manual && age>=0 && age<day))return;
        this.checking=true;
        try{
            const latest=await this.io.latest();
            this.prefs.update=newer(latest,this.version)?latest:'';
            this.checkText=this.prefs.update?'Обновить в Store · '+latest:'Установлена последняя версия';
        }catch(e){this.checkText='Нет связи с GitHub';}
        this.prefs.checked=now;this.save();this.checking=false;
    }
    async search(owner,text,format){
        if(typeof text!=='string'||text.length>115||discovery.norm(text).length<2)throw Error('query');
        const job={},fmt=['FLAC','MP3'].includes(format)?format:'any';
        this.requests.set(owner,job);
        const alive=()=>!this.closed&&this.requests.get(owner)===job;
        const local=this.tracks.filter(t=>t.kind!=='radio'&&t.kind!=='online'&&(fmt==='any'||fmt===t.codec)&&discovery.fits(t,text));
        let found=[],offline=false;
        try{found=await (this.io.find||online.find)(text,fmt,alive);}catch(e){offline=true;}
        if(!alive())return null;
        this.requests.delete(owner);
        const items=discovery.order(local.concat(found).filter(t=>fmt==='any'||t.codec===fmt),text).slice(0,80);
        // Keep only our own trusted candidates; never accept file names or stream URLs over HTTP.
        for(const t of items){
            const row=found.find(r=>r.id===t.id);
            const more=row?row.copies||[]:[];
            t.copies=(t.copies||[]).concat(more).filter((r,i,a)=>r.id!==t.id&&a.findIndex(u=>u.id===r.id)===i).slice(0,5);
        }
        const key=crypto.randomBytes(10).toString('hex');
        this.searches.set(key,{items,owner,fmt});
        // A second remote typing into search must not evict the first remote's active result.
        const own=[];
        for(const entry of this.searches)if(entry[1].owner===owner)own.push(entry[0]);
        if(own.length>2)this.searches.delete(own[0]);
        if(this.searches.size>32)this.searches.delete(this.searches.keys().next().value);
        return {key,tracks:items.map(safe),offline};
    }
    choose(owner,key,id){
        const group=this.searches.get(key);
        if(!group||group.owner!==owner||this.closed)return false;
        const index=group.items.findIndex(t=>t.id===id);
        if(index<0)return false;
        this.strict=group.fmt!=='any';
        const keep=new Set(this.prefs.likes);
        this.tracks=this.tracks.filter(t=>t.kind!=='online'||keep.has(t.id));
        for(const t of group.items)if(!this.tracks.some(r=>r.id===t.id))this.tracks.push(t);
        this.libraryRev++;
        return this.play(group.items.slice(),index,'Поиск');
    }
    quality(codec){
        const t=this.current();
        if(!t||!['FLAC','MP3'].includes(codec)||this.phase!=='playing'&&this.phase!=='paused')return false;
        if(t.codec===codec)return true;
        const pick=version(t,codec);
        if(!pick)return false;
        const queue=this.queue.slice();
        // The song ID belongs to the queue, the URL and codec to the chosen rendition.
        queue[this.index]=Object.assign({},pick,{id:t.id,sourceId:pick.sourceId||pick.id});
        return this.play(queue,this.index,this.label,false,{position:this.position,paused:this.phase==='paused',previous:t});
    }
    current(){return this.queue[this.index];}
    state(full){
        const t=this.current();
        const result={playId:this.generation,rev:this.rev,lib:this.libraryRev,id:t?t.id:'',phase:this.phase,
            position:this.position,total:this.total,progress:this.percent||0,label:this.label,error:this.error,
            likes:this.prefs.likes,queue:this.queue.map(s=>s.id),version:this.version,update:this.prefs.update||''};
        result.pendingPause=!!(this.phase==='loading'&&this.job&&this.job.paused);
        result.activeTrack=t?safe(t):null;
        result.variants=t?copies(t).map(r=>r.sourceId||r.id):[];
        result.formats=t?Array.from(new Set(copies(t).map(s=>s.codec))):[];
        if(full)result.tracks=this.tracks.map(safe);
        return result;
    }
    list(mode,reference){
        const t=reference||this.current(), all=this.tracks;
        if(mode==='queue')return this.queue;
        if(mode==='artist'||mode==='album')return t?all.filter(s=>s.artist===t.artist&&
            (mode==='artist'||s.album&&t.album===s.album)):[];
        if(mode==='likes')return all.filter(s=>this.prefs.likes.indexOf(s.id)>=0);
        if(['radio','usb','catalog','phone'].indexOf(mode)>=0)return all.filter(s=>s.kind===mode);
        return all.filter(s=>s.mood===mode);
    }
    mix(seed,taste){
        const p=taste||this.prefs;
        const artists=new Set(this.tracks.filter(t=>p.likes.indexOf(t.id)>=0).map(t=>t.artist));
        const weight=t=>{
            let n=Math.random()*8+(p.likes.indexOf(t.id)>=0?4:0)-Math.min(6,(p.skips[t.id]||0)*2);
            if(p.played[t.id]&&Date.now()-p.played[t.id]<3600000)n-=6;
            if(seed){
                if(seed.artist===t.artist)n+=9;
                if(seed.mood&&seed.mood===t.mood)n+=7;
                if(t.tags&&seed.tags&&seed.tags.split(', ').some(tag=>t.tags.split(', ').indexOf(tag)>=0))n+=3;
            }
            if(artists.has(t.artist))n+=3;
            return n;
        };
        const used=new Set(seed?[discovery.fold(seed.artist)+'|'+discovery.fold(seed.title)]:[]);
        const bag=this.tracks.filter(t=>{
            if(t.kind==='radio')return false;
            const id=discovery.fold(t.artist)+'|'+discovery.fold(t.title);
            if(used.has(id))return false;
            used.add(id);return true;
        }).map(t=>({t,n:weight(t)})).sort((a,b)=>b.n-a.n);
        const result=seed?[seed]:[];
        while(bag.length&&result.length<50){
            const last=result[result.length-1];
            const k=last?bag.findIndex(x=>x.t.artist!==last.artist):0;
            result.push(bag.splice(Math.max(0,k),1)[0].t);
        }
        return result;
    }
    async scan(roots){
        if(this.scanning)return;
        this.scanning=true;
        try{
            const found=await this.io.scan(roots);
            this.tracks=this.tracks.filter(t=>t.kind!=='usb').concat(found); this.libraryRev++;
            this.error=found.length?'':'На USB нет доступных FLAC';
        }finally{this.scanning=false;}
    }
    async upload(stream,title,allowed){
        if(this.uploading)throw Error('busy');
        const job=this.uploading={};
        const track={id:'p'+crypto.randomBytes(8).toString('hex'),artist:'С телефона',kind:'phone',
            title:title.replace(/[.]flac$/i,'').replace(/[\x00-\x1f]/g,' ').slice(0,96)||'FLAC',
            bytes:Number(stream.headers['content-length']),codec:'FLAC'};
        // A favorite changes rev, but only playback commands should supersede a transfer.
        const generation=this.generation;
        try{
            track.file=await this.io.prepare(track,job,()=>{},stream);
            if(this.closed||!allowed()||generation!==this.generation||job.interrupted){this.io.dispose(track.file);throw Error('changed');}
            const replaced=this.tracks.filter(s=>s.kind==='phone');
            this.tracks=this.tracks.filter(s=>s.kind!=='phone').concat(track);
            this.libraryRev++;this.play([track],0,'С телефона');
            replaced.forEach(s=>this.io.dispose(s.file));
        }finally{this.uploading=null;}
    }
    action(op,id,mode,rev,taste,playId){
        if(this.closed)return false;
        const t=id?this.tracks.find(s=>s.id===id):this.current();
        if(op==='pause'||op==='resume'){
            if(!this.current()||id!==this.current().id||playId!==this.generation)return false;
            const pause=op==='pause';
            if(this.uploading)this.uploading.interrupted=true;
            if(this.phase==='loading'&&this.job){
                this.job.paused=pause;this.rev++;return true;
            }
            if(this.phase!=='playing'&&this.phase!=='paused')return false;
            return pause===(this.phase==='paused')||this.action('toggle');
        }
        // Stop and a new song invalidate an open queue. Pauses and favorites do not.
        if(op==='play'&&mode==='queue'){
            if(playId!=null?playId!==this.generation:rev!=null&&rev!==this.rev)return false;
        }else if(rev!=null&&rev!==this.rev&&op!=='play'&&op!=='mix')return false;
        if(op==='quality')return this.quality(mode);
        if(op==='like' && t&&t.kind!=='phone'){
            const a=this.prefs.likes, i=a.indexOf(t.id);
            if(i>=0)a.splice(i,1);else a.unshift(t.id);
            this.prefs.saved=this.tracks.filter(r=>r.kind==='online'&&a.includes(r.id));
            this.save();this.rev++;return true;
        }
        if(op==='mix'){
            if(id&&(!t||t.kind==='radio'))return false;
            this.strict=false;
            return this.play(this.mix(id?t:null,taste),0,id?'Волна по треку':'Моя волна');
        }
        if(op==='play'&&t){
            const q=this.list(mode,t);
            const at=q.findIndex(r=>r.id===t.id);
            if(at<0)return false;
            if(mode!=='queue')this.strict=false;
            return this.play(q,at,mode==='queue'?this.label:
                ({radio:'В эфире',usb:'USB',catalog:'Каталог',phone:'С телефона',likes:'Избранное',
                    drive:'В дорогу',energy:'Бодро',night:'Вечер',focus:'Для фона',album:'Альбом',artist:'Исполнитель'})[mode]);
        }
        if(op==='stop'){this.stop();return true;}
        if(!this.current()){
            if(op==='toggle')return this.action('mix');
            return false;
        }
        if(op==='next'||op==='prev'){
            const old=this.current();
            if(op==='next'&&this.phase==='playing'&&this.position<30000&&old.kind==='catalog'){
                const p=this.prefs.skips;p[old.id]=Math.min(4,(p[old.id]||0)+1);this.save();
            }
            return this.play(this.queue,(this.index+(op==='next'?1:-1)+this.queue.length)%this.queue.length,this.label);
        }
        if(op!=='toggle')return false;
        if(this.phase==='loading'){this.stop();return true;}
        if(!this.media||this.phase==='error'||this.phase==='idle')return this.play(this.queue,this.index,this.label);
        if(this.uploading)this.uploading.interrupted=true;
        const pause=this.phase==='playing';
        if(this.current().kind==='radio'&&pause){this.stop();return true;}
        this.phase=pause?'paused':'playing';this.rev++;this.buttonPending=true;
        const generation=this.generation;
        this.lock(generation,async()=>{
            if(await this.media.problem())throw Error('busy');
            try{await this.media.button(pause?'PAUSE':'PLAY');}finally{this.buttonPending=false;}
        });
        return true;
    }
    lock(g,fn){
        this.serial=this.serial.then(()=>g===this.generation?fn():null)
            .catch(e=>{if(g===this.generation)this.fail(e);});
    }
    cancel(){
        this.generation++;this.buttonPending=false;
        if(this.job){
            this.job.cancelled=true;
            if(this.job.abort)this.job.abort();
            this.job=null;
        }
        if(this.file)this.io.dispose(this.file);
        this.file=null;
    }
    play(queue,index,label,liveRetry,resume){
        if(!queue[index])return false;
        this.cancel();
        if(!liveRetry)this.liveFailures=0;
        const g=this.generation, job=this.job={paused:!!(resume&&resume.paused)};let t=queue[index];
        this.rev++; this.queue=queue;this.index=index;this.phase='loading';this.label=label||'Музыка';
        this.position=0;this.total=t.ms||0;this.error='';this.percent=0;
        this.lock(g,async()=>{
            if(this.media){
                if(await this.media.problem())throw Error('busy');
                await this.media.button('PAUSE');
            }
            if(g!==this.generation)return;
            let reason,accepted=false;
            const manual=resume&&resume.previous;
            const alternatives=manual?[t,manual]:copies(t).filter(x=>!this.strict||x.codec===t.codec)
                .sort((a,b)=>Number(a.codec!==t.codec)-Number(b.codec!==t.codec));
            for(const candidate of alternatives){
                if(g!==this.generation)return;
                const disposable=['online','catalog','radio'].includes(candidate.kind);
                let file;
                try{
                    file=await this.io.prepare(candidate,job,p=>{if(g===this.generation)this.percent=p;});
                    if(g!==this.generation){if(disposable)this.io.dispose(file);return;}
                }catch(e){reason=e;continue;}
                if(disposable)this.file=file;
                if(!this.media)this.media=await this.open();
                if(g!==this.generation)return;
                let result;
                try{result=await this.media.play(file);}
                catch(e){
                    if(!['audio','format'].includes(e.message))throw e;
                    result={playing:false};
                }
                if(g!==this.generation)return;
                if(!result.playing){
                    reason=Error('audio');
                    if(disposable){this.io.dispose(file);this.file=null;}
                    continue;
                }
                const siblings=copies(t).filter(r=>(r.sourceId||r.id)!==(candidate.sourceId||candidate.id))
                    .map(r=>Object.assign({},r,{copies:undefined}));
                const active=Object.assign({},candidate,{id:t.id,sourceId:candidate.sourceId||candidate.id,copies:siblings});
                if(manual&&candidate===manual)this.error='Новая версия недоступна. Продолжаю в '+active.codec;
                this.queue[index]=t=active;
                const slot=this.tracks.findIndex(r=>r.id===t.id);
                // A fallback can come from online search even when the song belongs to USB or the catalog.
                if(slot!==-1&&this.tracks[slot].kind==='online'&&t.kind==='online'){
                    this.tracks[slot]=t;this.libraryRev++;
                }else if(slot!==-1&&(t.sourceId||t.id)===this.tracks[slot].id&&
                        (this.tracks[slot].bits!==candidate.bits||this.tracks[slot].hz!==candidate.hz)){
                    this.tracks[slot].bits=candidate.bits;this.tracks[slot].hz=candidate.hz;this.libraryRev++;
                }
                this.total=t.ms||0;accepted=true;break;
            }
            if(g!==this.generation)return;
            if(!accepted)throw reason&&messages[reason.message]?reason:Error('source');
            if(resume&&resume.position>0&&this.media.seek){
                await this.media.seek(resume.position).then(()=>{if(g===this.generation)this.position=resume.position;},()=>{
                    if(g===this.generation)this.error='Перемотка недоступна, играю с начала';
                });
            }
            if(g!==this.generation)return;
            let paused=false;
            while(paused!==job.paused){
                paused=job.paused;
                await this.media.button(paused?'PAUSE':'PLAY');
                if(g!==this.generation)return;
            }
            this.phase=paused?'paused':'playing';this.started=Date.now();this.rev++;
            if(t.kind==='catalog'){this.prefs.played[t.id]=Date.now();this.save();}
        });
        return true;
    }
    fail(error){
        this.stop();this.phase='error';this.error=messages[error.message]||'Аудиоканал BMW недоступен';
    }
    stop(){
        this.cancel();this.rev++;this.phase='idle';this.error='';this.position=0;
        this.lock(this.generation,async()=>{
            const m=this.media;this.media=null;
            if(m)await m.close().catch(()=>{});
        });
    }
    async tick(){
        if(this.polling||this.buttonPending||this.phase!=='playing'||!this.media)return;
        const g=this.generation,rev=this.rev;
        this.polling=true;
        try{
            const r=await Promise.all([this.media.get('currentItemTime'),this.media.get('playerState')]);
            if(g!==this.generation||rev!==this.rev)return;
            const elapsed=/"elapsed":(\d+)/.exec(r[0]), total=/"total":(\d+)/.exec(r[0]);
            if(elapsed)this.position=+elapsed[1];
            if(total&&+total[1])this.total=+total[1];
            if(/STATE_PLAY"/.test(r[1]))return;
            if(/STATE_PAUSE/.test(r[1])){
                if(this.uploading)this.uploading.interrupted=true;
                this.phase='paused';this.rev++;return;
            }
            if(!/STATE_(?:STOP|END|FINISH|IDLE)/.test(r[1]))return;
            if(this.current().kind==='radio'){
                if(Date.now()-this.started>20000)this.liveFailures=0;
                if(++this.liveFailures<=2)this.play(this.queue,this.index,this.label,true);
                else this.fail(Error('source'));
            }else if(this.total && this.total-this.position>3000)this.stop();
            else if(this.index+1<this.queue.length)this.play(this.queue,this.index+1,this.label);
            else if(this.label.indexOf('Волна')>=0||this.label==='Моя волна')this.action('mix');
            else this.stop();
        }finally{this.polling=false;}
    }
    close(){
        this.closed=true;this.requests.clear();this.searches.clear();
        if(this.uploading){this.uploading.cancelled=true;if(this.uploading.abort)this.uploading.abort();}
        this.stop();
        this.tracks.filter(t=>t.kind==='phone').forEach(t=>this.io.dispose(t.file));
        return this.serial;
    }
}
module.exports={Player,read,write,newer};
