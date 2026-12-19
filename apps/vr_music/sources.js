'use strict';
const fs = require('fs'), path = require('path'), https = require('https'), url = require('url');
const crypto = require('crypto'), execFile = require('child_process').execFile;
const MB = 1024*1024, MAX = 48*MB, LIVE = 12*MB;
const stations = [
    ['Main Mix','flac'], ['Rock Mix','rock-flac'], ['Mellow Mix','mellow-flac'], ['Global Mix','global-flac'],
    ['Русское Радио','https://rusradio.hostingradio.ru/rusradio128.mp3'],
    ['НАШЕ Радио','https://nashe1.hostingradio.ru/nashe-256'],
    ['Радио Jazz','https://nashe1.hostingradio.ru/jazz-128.mp3'],
    ['Rock FM','https://nashe1.hostingradio.ru/rock-128.mp3']
].map((s,i) => ({
    id:'r'+i, title:s[0], artist:i<4?'Radio Paradise':'Россия', kind:'radio',
    url:i<4?'https://stream.radioparadise.com/'+s[1]:s[1], codec:i<4?'FLAC':'MP3'
}));
const library = require('./tracks').map(t=>Object.assign({},t,{
    id:t.archive+'-'+t.number,kind:'catalog',codec:'FLAC'
})).concat(stations);

function mounts(){
    try {
        return fs.readFileSync('/proc/mounts','utf8').split('\n').map(line=>line.split(' ')[1])
            .filter(p=>/^\/media\/[^/]+$/.test(p) || /^\/(mnt|fs|run\/media)\/usb[^/]*(\/[^/]+)?$/i.test(p))
            .map(p=>p.replace(/\\040/g,' '));
    } catch(e){return [];}
}
const read = require('util').promisify(fs.readdir), stat = require('util').promisify(fs.lstat);
async function scan(roots){
    const found=[], dirs=(roots||mounts()).map(root=>[root,0]);
    let remaining=4000;
    while(dirs.length && remaining>0 && found.length<400){
        const pair=dirs.shift(), dir=pair[0];
        let names;
        try{
            if(!(await stat(dir)).isDirectory())continue;
            names=(await read(dir)).sort();
        }catch(e){continue;}
        for(const n of names){
            if(--remaining<0 || found.length>=400)break;
            if(n[0]==='.')continue;
            const file=path.join(dir,n);
            let st;
            try{st=await stat(file);}catch(e){continue;}
            if(st.isDirectory() && pair[1]<6)dirs.push([file,pair[1]+1]);
            if(!st.isFile()||!/[.]flac$/i.test(n))continue;
            const parts=n.slice(0,-5).split(' - ');
            found.push({id:'u'+crypto.createHash('sha256').update(file).digest('hex').slice(0,16),
                kind:'usb',file,title:parts.pop(),artist:parts.join(' - ')||'USB',codec:'FLAC'});
        }
    }
    return found;
}
function room(bytes){
    return new Promise((resolve,reject)=>{
        execFile('df',['-Pk','/tmp'],{timeout:2500},(error,out)=>{
            const cols=String(out).trim().split('\n').pop().trim().split(/\s+/);
            if(!error && +cols[cols.length-3]*1024>bytes+32*MB)resolve();
            else reject(Error('space'));
        });
    });
}
function dispose(file){if(file)try{fs.unlinkSync(file);}catch(e){}}
function tmp(ext){return '/tmp/vrmusic-'+crypto.randomBytes(12).toString('hex')+'.'+ext;}

// Icecast sends Ogg FLAC. Preserve the compressed frames and STREAMINFO, without transcoding.
function oggFlac(){
    let data=Buffer.alloc(0), header=false, frames=[], size=0;
    return chunk=>{
        data=Buffer.concat([data,chunk]);
        const out=[];
        while(data.length>=27){
            if(data.toString('ascii',0,4)!=='OggS')throw Error('format');
            const n=data[26], begin=27+n;
            if(data.length<begin)break;
            let end=begin;
            for(let i=27;i<begin;i++)end+=data[i];
            if(data.length<end)break;
            let at=begin;
            for(let i=27;i<begin;i++){
                const len=data[i];
                frames.push(data.slice(at,at+len)); size+=len; at+=len;
                if(size>MB || frames.length>5000)throw Error('format');
                if(len===255)continue;
                const packet=Buffer.concat(frames);
                frames=[]; size=0;
                if(!header){
                    if(packet.length<51||packet.toString('ascii',9,13)!=='fLaC')throw Error('format');
                    const info=Buffer.from(packet.slice(9,51));
                    info[4]=128;
                    out.push(info); header=true;
                }else if(packet[0]===255 && (packet[1]&254)===248)out.push(packet);
            }
            data=data.slice(end);
        }
        return Buffer.concat(out);
    };
}

function request(address,job,depth){
    const u=new url.URL(address);
    if(depth>5||u.protocol!=='https:'||u.username||u.password||u.port&&u.port!=='443'||
        !/(^|\.)(archive\.org|radioparadise\.com|hostingradio\.ru|raw\.githubusercontent\.com)$/i.test(u.hostname))
        return Promise.reject(Error('source'));
    return new Promise((resolve,reject)=>{
        if(job.cancelled)return reject(Error('cancelled'));
        const req=https.get(address,{headers:{'User-Agent':'ZhenechekMusic/0.1'}},res=>{
            if(res.statusCode===200)return resolve(res);
            res.destroy();
            if(res.statusCode>=300 && res.statusCode<400 && res.headers.location){
                resolve(request(url.resolve(address,res.headers.location),job,depth+1));
            }else reject(Error('source'));
        });
        const timer=setTimeout(()=>req.destroy(Error('timeout')),20000);
        req.once('response',()=>clearTimeout(timer));
        req.on('error',e=>{clearTimeout(timer);reject(e);});
        job.abort=()=>req.destroy(Error('cancelled'));
    });
}

// Only play paths created here or selected by the bounded USB scan. No phone-provided paths or URLs.
async function prepare(t,job,progress,incoming){
    if(t.kind==='usb'){
        if(!(await stat(t.file)).isFile()||fs.realpathSync(t.file)!==t.file)throw Error('usb');
        return t.file;
    }
    if(t.kind==='phone'&&!incoming)return t.file;
    const live=t.kind==='radio',limit=live?LIVE:t.bytes;
    if(!(limit>=42 && limit<=MAX))throw Error('space');
    await room(limit);
    if(job.cancelled)throw Error('cancelled');
    const src=incoming||await request(t.url,job,0);
    if(job.cancelled){if(!incoming)src.destroy();throw Error('cancelled');}
    const mp3=t.codec==='MP3', extract=live&&!mp3?oggFlac():x=>x;
    return new Promise((resolve,reject)=>{
        const file=tmp(mp3?'mp3':'flac');
        let bytes=0,done=false,ready=false,head=Buffer.alloc(0),fd;
        try{fd=fs.openSync(file,'wx',0o644);}catch(e){src.destroy();reject(Error('space'));return;}
        function finish(error){
            if(done)return;
            done=true;
            clearTimeout(timer);
            try{fs.closeSync(fd);}catch(e){}
            if(error||!live&&bytes!==limit||bytes<42){
                if(!ready){dispose(file);reject(error||Error('format'));}
            }else resolve(file);
            if(!incoming && !src.complete)src.destroy();
            if(incoming && error)src.resume();
        }
        const timer=setTimeout(()=>finish(Error('timeout')),live?900000:150000);
        job.abort=()=>{finish(Error('cancelled'));dispose(file);};
        src.setTimeout(18000,()=>finish(Error('timeout')));
        src.on('error',finish);
        src.on('aborted',()=>finish(Error('source')));
        src.on('end',()=>finish());
        src.on('data',buf=>{
            if(done)return;
            try{
                const chunk=extract(buf);
                if(!chunk.length)return;
                if(bytes+chunk.length>limit){
                    if(live&&ready)finish();else finish(Error('space'));
                    return;
                }
                if(head.length<42){
                    head=Buffer.concat([head,chunk.slice(0,42-head.length)]);
                    if(head.length===42){
                        if(!mp3){
                            if(head.toString('ascii',0,4)!=='fLaC'||head.readUIntBE(5,3)!==34)return finish(Error('format'));
                            t.hz=head.readUIntBE(18,3)>>>4;t.bits=((head.readUInt16BE(20)>>>4)&31)+1;
                            if(!t.hz||t.bits<4)return finish(Error('format'));
                        }else if(head.toString('ascii',0,3)!=='ID3'&&!(head[0]===255&&(head[1]&224)===224))return finish(Error('format'));
                    }
                }
                let at=0;
                while(at<chunk.length){
                    const n=fs.writeSync(fd,chunk,at,chunk.length-at);
                    if(!n)throw Error('space');
                    at+=n;
                }
                bytes+=chunk.length;
                if(!ready)progress(Math.min(100,Math.round(100*bytes/(live?(mp3?98304:524288):limit))));
                if(live && !ready && bytes>=(mp3?98304:524288)){
                    ready=true; resolve(file);
                }
            }catch(e){finish(Error('format'));}
        });
    });
}

async function latest(){
    const response=await request('https://raw.githubusercontent.com/asloocod/bmw-mgu-apps-public/main/apps/vr_music/app.json',{},0);
    return new Promise((resolve,reject)=>{
        let text='';
        response.setEncoding('utf8');
        response.on('data',s=>{text+=s;if(text.length>32768)response.destroy(Error('length'));});
        response.on('error',reject);
        response.on('aborted',()=>reject(Error('source')));
        response.setTimeout(12000,()=>response.destroy(Error('timeout')));
        response.on('end',()=>{
            try{
                const spec=JSON.parse(text);
                if(spec.id!=='vr_music'||!/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(spec.version))throw Error('version');
                resolve(spec.version);
            }catch(e){reject(e);}
        });
    });
}
module.exports={library,prepare,scan,dispose,latest,MAX,oggFlac};
