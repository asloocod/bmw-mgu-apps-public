'use strict';
const http=require('http'), os=require('os'), crypto=require('crypto');
const {read,write}=require('./player');
const random=()=>crypto.randomBytes(24).toString('hex');
const digest=value=>crypto.createHash('sha256').update(value).digest('hex');
const local=s=>/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(s);
function interfaces(){
    const all=os.networkInterfaces(),addresses=[];
    for(const name of Object.keys(all))for(const i of all[name]){
        if(!i.internal&&local(i.address))addresses.push(i.address);
    }
    return addresses.sort((a,b)=>Number(b==='172.16.222.97')-Number(a==='172.16.222.97'));
}
class Remote {
    constructor(player,dir){
        this.player=player; this.dir=dir; this.keys=read(dir,'phones.json',[]);
        this.address='';this.port=18767;this.code='';this.when=0;this.seen=new Map();
    }
    create(){
        this.code=random();this.when=Date.now()+120000;
        return this.link();
    }
    link(){return this.address&&this.code&&this.when>Date.now()?'http://'+this.address+'/#pair='+this.code:'';}
    count(){return this.keys.filter(k=>Date.now()-(this.seen.get(k)||0)<5500).length;}
    forget(){
        write(this.dir,'phones.json',[]);this.keys=[];this.code='';this.seen.clear();
    }
    async listen(host,port){
        this.close();
        if(!host)return;
        const server=http.createServer((req,res)=>this.request(req,res));
        this.server=server;
        server.maxConnections=18; server.setTimeout(25000);
        server.on('error',()=>{if(this.server===server)this.address='';});
        return new Promise((resolve,reject)=>{
            server.once('error',reject);
            server.listen(port==null?this.port:port,host,()=>{
                this.address=host+':'+server.address().port;resolve();
            });
        });
    }
    close(){
        this.address='';this.code='';
        if(this.server)try{this.server.close();}catch(e){}
        this.server=null;
    }
    request(req,res){
        res.setHeader('Cache-Control','no-store');
        res.setHeader('Referrer-Policy','no-referrer');
        res.setHeader('X-Content-Type-Options','nosniff');
        res.setHeader('Content-Security-Policy',"default-src 'none'; connect-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'");
        const send=(status,data)=>{
            if(res.finished)return;
            res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
            res.end(JSON.stringify(data||{}));
        };
        const h=req.headers,ip=req.socket.remoteAddress;
        if(!this.address||h.host!==this.address||!(local(ip)||ip==='127.0.0.1')||
           h.origin&&h.origin!=='http://'+this.address)return send(403);
        if(req.method==='GET'&&req.url==='/'){
            res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(require('./phone'));return;
        }
        if(req.method!=='POST'||h['x-music']!=='1')return send(403);
        const token=digest(h['x-player']||'');
        const allowed=()=>this.keys.indexOf(token)>=0&&!!this.address;
        if(req.url!=='/pair'&&!allowed())return send(401);
        if(allowed())this.seen.set(token,Date.now());
        const p=this.player;
        if(req.url==='/file'){
            if(!Number(h['content-length'])||Number(h['content-length'])>require('./sources').MAX)return send(413);
            let title;
            try{title=decodeURIComponent(h['x-name']||'');}catch(e){return send(400);}
            p.upload(req,title,allowed).then(
                ()=>allowed()?send(200,p.state(true)):send(401),
                e=>allowed()?send(409,{error:e.message==='changed'?'Выбор изменился. Отправьте заново.':'Проверьте файл FLAC и свободное место',state:p.state(true)}):send(401));
            return;
        }
        // A mix carries up to 50 favorites and 20 skipped tracks from the phone.
        const limit=req.url==='/action'?8192:2048;
        if(!['/pair','/state','/action','/search'].includes(req.url)||+h['content-length']>limit)return send(400);
        let raw='';
        req.setEncoding('utf8');
        req.on('error',()=>send(400));
        req.on('data',chunk=>{raw+=chunk;if(Buffer.byteLength(raw)>limit)req.destroy();});
        req.on('end',async()=>{
            try{
                const body=JSON.parse(raw);
                if(req.url==='/pair'){
                    if(!this.link()||this.code!==body.code)return send(401);
                    const key=random(),keys=[digest(key)].concat(this.keys).slice(0,12);
                    write(this.dir,'phones.json',keys);
                    this.keys=keys;this.code='';
                    return send(200,{key});
                }
                if(!allowed())return send(401);
                if(req.url==='/search'){
                    const result=await p.search(token,body.q,body.format);
                    if(!allowed())return send(401);
                    return result?send(200,result):send(409);
                }
                if(req.url==='/action'){
                    if(body.op==='choose'){
                        if(!p.choose(token,body.key,body.id))return send(409,{error:'Обновите поиск'});
                    }else
                    if(body.op==='scan')await p.scan();
                    else {
                        let taste;
                        if(body.op==='mix'&&Array.isArray(body.liked)){
                            taste={likes:body.liked.filter(v=>typeof v==='string').slice(0,60),skips:{},played:{}};
                            if(Array.isArray(body.skipped))for(const id of body.skipped.slice(0,24)){
                                if(typeof id==='string'&&/^[a-z0-9_-]+$/i.test(id))taste.skips[id]=3;
                            }
                        }
                        if(!p.action(body.op,body.id,body.mode,+body.rev,taste,body.playId))return send(409,{error:'Очередь изменилась',state:p.state(true)});
                    }
                }
                if(allowed())send(200,p.state(body.lib!==p.libraryRev));else send(401);
            }catch(e){send(400);}
        });
    }
}
module.exports={Remote,interfaces};
