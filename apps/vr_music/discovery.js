'use strict';
// Shared by the car and handset. IO adapters keep origin URLs outside of controller requests.
const Discovery=(()=>{
    const clean=v=>String(v||'').replace(/\s*[\[(](?:www\.)?[\w.-]+\.(?:net|org|ru|com|me)[\])]/gi,'').trim();
    const norm=v=>clean(v).toLowerCase().replace(/ё/g,'е').normalize('NFD').replace(/и\u0306/g,'й')
        .replace(/[\u0300-\u036f'’]/g,'').replace(/[^a-zа-я0-9\u0370-\uffff]+/g,' ').trim();
    const aliases={гуф:'guf',макан:'macan',эминем:'eminem',эминэм:'eminem',юселф:'yourself',юрселф:'yourself',
        юсэлф:'yourself',луз:'lose',дмх:'dmx',диэмэкс:'dmx',асфальт:'asphalt',баста:'basta',мираж:'mirazh',кипелов:'kipelov',бианка:'bianka',фейс:'face',
        смысловые:'smyslovye',галлюцинации:'gallyutsinatsii',
        линкин:'linkin',парк:'park',кино:'kino',земфира:'zemfira',скриптонит:'scriptonite',акдс:'acdc'};
    const alternate=w=>Object.prototype.hasOwnProperty.call(aliases,w)?aliases[w]:w;
    const fold=v=>norm(v).split(' ').map(alternate).join(' ');
    const same=t=>fold(t.artist)+'|'+fold(t.title);
    const terms=q=>norm(q).split(' ').filter(Boolean).slice(0,10);
    const phrase=(text,term)=>(' '+text+' ').includes(' '+term+' ');
    function fits(t,q){
        const hay=fold([t.artist,t.title,t.album].join(' '));
        return terms(q).every(w=>phrase(hay,alternate(w)));
    }
    function artistMatch(t,q){
        const name=fold(q);
        return fold(t.artist)===name||String(t.artist).split(/[,/&;]| feat\.? | ft\.? | и /i).some(a=>fold(a)===name);
    }
    const quality=codec=>({FLAC:16,WAV:15,OPUS:8,M4A:7,AAC:6,OGG:5,MP3:3})[codec]||1;
    const fidelity=t=>['FLAC','WAV'].includes(t.codec)?100000000+(+t.bits||16)*1000000+(+t.hz||0)+quality(t.codec):
        (+t.bps||0)+quality(t.codec)*1000;
    function score(t,q){
        const text=fold(q),artist=fold(t.artist),song=fold(t.title);
        return (artist+' '+song===text||song+' '+artist===text?100:artist===text||song===text?70:
            phrase(artist+' '+song,text)?50:10)+(t.codec==='FLAC'?16:t.codec==='WAV'?15:Math.min(8,fidelity(t)/48000))+(t.ms>80000?5:-6)-(/^(intro|outro|интро|вступление|аутро|скит|skit)$/i.test(t.title)?10:0)
            -(/\b(remix|cover|demo|karaoke|tribute|instrumental)\b/i.test(t.title)&&!phrase(text,'remix')?9:0);
    }
    function order(rows,q){
        const all=new Map(),variants=new Map();
        for(const t of rows){
            if(!fits(t,q))continue;
            const base=same(t);
            let key=base,version=1;
            while(all.has(key)&&t.ms&&all.get(key).ms&&Math.abs(all.get(key).ms-t.ms)>Math.max(4500,t.ms*.025))key=base+'|'+(++version);
            const old=all.get(key);
            if(!variants.has(key))variants.set(key,[]);
            if(!variants.get(key).some(v=>v.codec===t.codec&&v.ref===t.ref&&v.id===t.id))variants.get(key).push(t);
            if(!old||fidelity(t)>fidelity(old))all.set(key,t);
        }
        return Array.from(all.entries(),entry=>{const key=entry[0],t=entry[1];return Object.assign({},t,{
            copies:variants.get(key).filter(v=>v!==t&&Math.abs(v.ms-t.ms)<=Math.max(4500,t.ms*.025))
                .sort((a,b)=>Number(a.codec===t.codec)-Number(b.codec===t.codec)||Number(b.codec==='MP3')-Number(a.codec==='MP3')||fidelity(b)-fidelity(a)).slice(0,5)
        })}).sort((a,b)=>score(b,q)-score(a,q));
    }
    function queries(q){
        const words=terms(q),latin=words.map(alternate);
        const variants=[words];
        if(latin.join(' ')!==words.join(' ')&&!words.includes('баста')&&!words.includes('кино'))variants.push(latin);
        for(const k of Object.keys(aliases))if(words.includes(aliases[k])&&variants.length<3){
            variants.push(words.map(w=>w===aliases[k]?k:w));
        }
        return variants;
    }
    // Restrict broad searches to matching artist credits and recognizable release titles.
    function choose(hits,q){
        const a=fold(q);
        const grade=d=>{
            const artist=fold(d.artist),title=fold(d.title);
            const hit=artist===a?8:artist.startsWith(a+' ')?6:title.startsWith(a+' ')?6:phrase(artist,a)?5:title===a?3:2;
            return hit*10+(d.flac?4:0)-(/radio station|aircheck|drum kit/i.test(title)?60:0);
        };
        return hits.filter(d=>grade(d)>0).sort((a,b)=>grade(b)-grade(a));
    }
    async function find(q,io,opts){
        opts=opts||{};
        const words=terms(q);
        if(!words.length)return [];
        const alive=opts.alive||(()=>true),seen=new Set(),out=[],extras=new Map();
        const formats=opts.formats||'FLAC', limit=opts.limit||8;
        const permitted=c=>formats==='any'||formats.split(',').includes(c);
        let responses=0,successes=0;
        async function batch(text,count,author){
            let docs;
            try{docs=await io.docs(queries(text),formats,!!author);responses++;}catch(e){return;}
            if(!alive())return;
            const list=choose(docs,text).filter(d=>!seen.has(d.key)).slice(0,count);
            if(!list.length){successes++;return;}
            let next=0;
            const groups=[];
            async function worker(){
                while(next<list.length&&alive()){
                    const i=next++,d=list[i];seen.add(d.key);
                    try{
                        const tracks=await io.release(d,formats);
                        successes++;
                        const applicable=tracks.filter(t=>t.title&&t.artist&&t.ms>=(opts.album?5000:30000)&&fits(t,q)&&!/(?:podcast|подкаст|аудиокниг)/i.test(t.title+' '+t.album));
                        groups[i]=applicable.filter(t=>permitted(t.codec));
                        for(const t of applicable)if(!permitted(t.codec)){
                            const key=same(t);
                            if(!extras.has(key)||fidelity(t)>fidelity(extras.get(key)))extras.set(key,t);
                        }
                    }catch(e){groups[i]=[];}
                }
            }
            await Promise.all([worker(),worker(),worker()]);
            for(const a of groups)if(a)out.push.apply(out,a.slice(0,160));
        }
        await batch(q,limit);
        if(alive()&&words.length<=3&&!out.some(t=>artistMatch(t,q)||fold(t.title)===fold(q)||phrase(fold(t.artist+' '+t.title),fold(q))&&words.length>1)){
            await batch(q,3,true);
        }
        if(alive()&&!out.length&&words.length>1){
            const roots=[words[0]];
            if(words.length>=3)roots.unshift(words.slice(0,2).join(' '));
            for(const root of roots){
                if(root.length<2||!alive())continue;
                await batch(root,Math.min(5,limit));
                if(out.length)break;
            }
        }
        if(!responses||!successes)throw Error('Не удалось получить каталог. Проверьте интернет.');
        const exact=out.filter(t=>artistMatch(t,q));
        const direct=exact.length?exact:out.filter(t=>phrase(fold(t.artist),fold(q)));
        const rows=order(direct.length?direct:out,q).slice(0,80);
        for(const t of rows){
            const v=extras.get(same(t));
            if(v&&Math.abs(v.ms-t.ms)<=Math.max(4500,t.ms*.025))t.copies.unshift(v);
        }
        return rows;
    }
    return {find,clean,norm,fold,fits,order,terms,queries};
})();
if(typeof module!=='undefined')module.exports=Discovery;
