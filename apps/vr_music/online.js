'use strict';
const https=require('https'),url=require('url'),crypto=require('crypto');
const Discovery=require('./discovery'),src=require('./sources');
const cache=new Map();
function shared(key,fn){
    const entry=cache.get(key);
    if(entry&&entry.until>Date.now())return entry.p;
    const item={until:Date.now()+300000};
    item.p=fn().catch(e=>{cache.delete(key);throw e;});
    cache.set(key,item);
    if(cache.size>32)cache.delete(cache.keys().next().value);
    return item.p;
}
function json(address){
    return new Promise((resolve,reject)=>{
        const req=https.get(address,{headers:{'User-Agent':'ZhenechekMusic/0.2'}},res=>{
            if(res.statusCode!==200){res.destroy();fail(Error('catalog'));return;}
            const chunks=[];let size=0;
            res.on('error',fail);res.on('aborted',()=>fail(Error('source')));
            res.on('data',part=>{
                size+=part.length;
                if(size>3500000){fail(Error('limit'));res.destroy();return;}
                chunks.push(part);
            });
            res.on('end',()=>{
                clearTimeout(timer);
                try{resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));}catch(e){reject(e);}
            });
        });
        const timer=setTimeout(()=>{req.destroy();fail(Error('timeout'));},10500);
        function fail(e){clearTimeout(timer);reject(e);}
        req.on('error',fail);
    });
}
async function docs(variants,fmt,author){
    const clauses=variants.map(words=>'('+words.map(w=>author?'creator:"'+w+'"':'(title:"'+w+'" OR creator:"'+w+'")').join(' AND ')+')');
    const query='mediatype:audio AND NOT access-restricted-item:true AND '+(fmt==='FLAC'?'format:Flac AND ':'')+'('+clauses.join(' OR ')+')';
    const u=new url.URL('https://archive.org/advancedsearch.php');
    const fields={q:query,'fl[]':'identifier,title,creator,format','sort[]':'downloads desc',rows:60,output:'json'};
    Object.keys(fields).forEach(k=>u.searchParams.set(k,fields[k]));
    return shared(u.href,async()=>{
        const rows=(await json(u.href)).response.docs;
        return rows.filter(d=>/^[\w-][\w.-]{1,179}$/.test(d.identifier)).map(d=>({
            title:String(d.title||''),artist:String(d.creator||''),key:d.identifier,flac:/flac/i.test(String(d.format))
        }));
    });
}
function parse(item,doc){
    const meta=doc.metadata;
    if(!meta||meta.identifier!==item||String(meta['access-restricted-item'])==='true'||!Array.isArray(doc.files))return [];
    const rows=[],artists=new Map(doc.files.map(f=>[f.name,f.artist]));
    for(const f of doc.files){
        const name=String(f.name||''),codec=/\.flac$/i.test(name)?'FLAC':/\.mp3$/i.test(name)?'MP3':'';
        if(!codec||String(f.private)==='true'||!name||name.length>500||name.includes('..')||name[0]==='/'||name.includes('\\'))continue;
        const duration=String(f.length||'').split(':').reduce((n,k)=>60*n+Number(k),0);
        const bytes=Number(f.size);
        if(!Number.isFinite(duration)||duration<30||duration>3600||!Number.isSafeInteger(bytes)||bytes<1024||bytes>src.MAX)continue;
        const base=name.split('/').pop().replace(/\.[^.]+$/,'').replace(/^\d{1,3}[\s.-]+/,'').replace(/_/g,' ');
        const parts=base.split(' - ');
        const title=Discovery.clean(f.title||parts[parts.length-1]).slice(0,180);
        const artist=Discovery.clean(f.artist||(f.original&&artists.get(f.original))||meta.creator||(parts.length>1?parts[0]:String(meta.title||'').split(' - ').length>1?String(meta.title).split(' - ')[0]:'')).slice(0,150);
        if(!artist||!title)continue;
        const address='https://archive.org/download/'+item+'/'+name.split('/').map(encodeURIComponent).join('/');
        const id='net-'+crypto.createHash('sha256').update(address).digest('hex').slice(0,24);
        rows.push({kind:'online',id,url:address,artist,title,codec,bytes,bps:Math.round(8*bytes/duration),ms:Math.round(duration*1000),
            album:Discovery.clean(f.album||meta.title).slice(0,140)});
        if(rows.length>=300)break;
    }
    return rows;
}
function release(d){
    return shared(d.key,async()=>parse(d.key,await json('https://archive.org/metadata/'+d.key)));
}
async function find(q,fmt,alive){
    return Discovery.find(q,{docs,release},{formats:['FLAC','MP3'].includes(fmt)?fmt:'any',alive});
}
module.exports={find,docs,release,parse};
