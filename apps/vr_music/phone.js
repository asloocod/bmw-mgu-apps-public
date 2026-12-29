'use strict';
module.exports=String.raw`<!doctype html>
<html lang="ru"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#101115"><meta name="apple-mobile-web-app-capable" content="yes">
<title>Zhenechek music</title>
<style>
*{box-sizing:border-box}body{font:16px -apple-system,BlinkMacSystemFont,system-ui,sans-serif;color:#fafafa;background:#101115;margin:0 auto;max-width:700px;padding:max(18px,env(safe-area-inset-top)) 18px 110px}
button,input,label{color:inherit;border:0;background:transparent;font:inherit;cursor:pointer;touch-action:manipulation}
button,label{min-height:44px;border-radius:22px;font-weight:600}header,nav,.bar,.controls,.row,.tabs{display:flex;align-items:center;gap:9px}header{justify-content:space-between;margin:5px 0 20px;font-weight:800;font-size:21px;letter-spacing:-.8px}
header b{color:#ffa579}small,#status{color:#b8b9c1;font-size:13px;font-weight:500;letter-spacing:0}#status{color:#ffb18a}
#player{border-radius:24px;padding:21px 19px;background:radial-gradient(ellipse at 95% 0,#ae4531,transparent 67%),linear-gradient(135deg,#331f46,#271728)}
#label{padding:0;min-height:32px;text-align:left;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#ffbd97;text-transform:uppercase;font-weight:750;letter-spacing:1px;font-size:12px}
h1{font-size:28px;letter-spacing:-1px;margin:18px 0 5px}h1,#artist,.row strong,.row small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
#artist{color:#f2dad5;max-width:100%;padding:0;min-height:26px;text-align:left;font-size:16px;font-weight:400}
.controls{justify-content:space-between;margin:9px 0 0}.controls button{width:48px;height:48px;display:grid;place-items:center}.controls button svg{width:24px;height:24px;fill:currentColor}
#toggle{width:62px;height:62px;border-radius:100%;background:#ffad7e;color:#271316}
.bar{margin:16px 0 0;color:#d1bec5;font-size:12px;font-variant-numeric:tabular-nums}
progress{flex:1;height:5px;min-width:60px;border:none;appearance:none}progress::-webkit-progress-bar{background:#ffffff33;border-radius:5px}progress::-webkit-progress-value{background:#ffb58a;border-radius:5px}
nav,.tabs{overflow-x:auto;scrollbar-width:none;padding:14px 0 10px}nav button,.tabs button,label{padding:10px 16px;background:#232429;flex:none;font-size:14px;white-space:nowrap}
.active{background:#3a2924!important;color:#ffb287!important}nav #mix{background:#ffb287;color:#211512}#q{background:#1e1f24;border-radius:16px;padding:14px 15px;width:100%;cursor:text}
.row{width:100%;margin:0;padding:9px 0;text-align:left;min-height:66px}.row>span{flex:1;min-width:0}.row small{margin-top:3px}.row em{font:600 11px system-ui;color:#ffc59d}
.row i{background:linear-gradient(135deg,#96463f,#402038);width:45px;height:45px;border-radius:12px;text-align:center;line-height:45px;font-style:normal;font-size:20px}
.row:nth-child(3n+2) i{background:linear-gradient(135deg,#3c666b,#123037)}.row:nth-child(3n) i{background:linear-gradient(135deg,#835297,#2b2239)}.row.current strong,#like.liked,#notice{color:#ffae83}
#notice{font-size:14px;line-height:1.5;margin:12px 0 0}#notice:empty{display:none}
#tabs{padding-top:10px}#heading{font-size:21px;margin:10px 0 6px}#footer{margin-top:20px;line-height:1.6}
.search{display:flex;gap:8px}#q{min-width:0;flex:1}select{font:600 14px system-ui;border:none;border-radius:16px;background:#27282d;color:#ffb287;padding:0 10px}
.row{height:66px;overflow:hidden}.row i,.row em{flex:none}.row em{letter-spacing:.25px}.row strong{font-weight:550}
#heading{font-size:18px;min-height:26px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#label:not(:disabled){background:#ffffff14;border-radius:10px;padding:0 10px}
#label:disabled{opacity:1}h1{margin-top:10px}
</style></head><body>
<header><div><b>∿</b> Zhenechek music</div><span id="status">Связь с BMW…</span></header>
<div id="player"><button id="label" aria-label="Изменить качество">Моя волна</button><h1 id="title">Что включить?</h1>
<button id="artist">Выберите музыку ниже</button>
<div class="bar"><div id="pos">0:00</div><progress value="0" max="1"></progress><div id="total">0:00</div></div>
<div class="controls">
<button id="like" aria-label="В избранное"></button><button id="prev" aria-label="Назад"></button>
<button id="toggle" aria-label="Старт или пауза"></button><button id="next" aria-label="Далее"></button>
<button id="seed" aria-label="Волна по треку"></button></div></div>
<div id="notice" role="status"></div>
<form id="linkForm" hidden>
 <label for="pairUrl">Если открыли ярлык впервые, вставьте ссылку из нового QR на экране BMW.</label>
 <div class="search"><input id="pairUrl" type="url" inputmode="url" autocomplete="off" placeholder="Ссылка из QR-кода" required><button>Подключить</button></div>
</form>
<nav><button id="mix">Моя волна</button><button id="line">Очередь</button><label>С телефона<input type="file" accept=".flac,audio/flac" id="file" hidden></label></nav>
<div class="search"><input type="search" maxlength="110" id="q" placeholder="Трек, артист, альбом" autocomplete="off">
<select id="format" aria-label="Качество поиска"><option value="any">Авто</option><option>FLAC</option><option>MP3</option></select></div>
<div id="tabs" class="tabs"></div><h2 id="heading">Каталог</h2><main></main>
<small id="footer">Для файлов с телефона доступны FLAC до 48 МБ. Используйте пульт на стоянке или передайте пассажиру.</small>
<script>
'use strict'
const el=s=>document.querySelector(s),put=(id,v)=>el('#'+id).textContent=v
const icon=path=>'<svg viewBox="0 0 24 24"><path d="'+path+'"/></svg>'
const play=icon('M6 3v18l15-9z'),pause=icon('M5 4h5v16H5zM14 4h5v16h-5z')
el('#toggle').innerHTML=play
el('#like').innerHTML=icon('M12 21S2 15 2 8a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 7-10 13-10 13')
el('#next').innerHTML=icon('M4 4v16l12-8zM17 4h3v16h-3z')
el('#prev').innerHTML=icon('M20 4v16L8 12zM4 4h3v16H4z')
el('#seed').innerHTML=icon('M2 9h2v6H2zM7 5h2v14H7zM12 1h2v22h-2zM17 6h2v12h-2zM22 9h2v6h-2z')
let state={},tracks=[],mode='catalog',filter='',seen='',busy=false,opSeq=0,token=localStorage.getItem('bmw')||''
const taste=JSON.parse(localStorage.getItem('taste')||'{"liked":[],"skipped":[]}')
const groups={catalog:'Каталог',radio:'Радио',likes:'Избранное',usb:'USB',drive:'В дорогу',energy:'Бодро',night:'Вечер',focus:'Для фона'}
const selected=id=>tracks.find(t=>t.id===id)
function markCurrent(row){
 const active=row.dataset.id===state.id||el('#format').value==='any'&&batch&&(state.variants||[]).includes(row.dataset.id)
 row.classList.toggle('current',!!active)
 row.querySelector('i').textContent=active?'∿':row.querySelector('strong').textContent.slice(0,1)
 const title=active&&(state.activeTrack||selected(state.id))
 row.querySelector('em').textContent=title?title.codec+(title.bits?' '+title.bits+'/'+(title.hz/1000):''):row.dataset.codec
}
const time=n=>Math.floor(n/60000)+':'+String(Math.floor(n/1000)%60).padStart(2,'0')
function browse(k,ref){
 cancelSearch();mode=k;el('#format').hidden=k==='radio';el('#q').placeholder=k==='radio'?'Искать станцию':'Трек, артист, альбом';filter=ref||'';el('#q').value='';seen='';list()
 if(k==='usb')request('scan')
}
Object.keys(groups).forEach(k=>{
 const b=document.createElement('button');b.textContent=groups[k];b.id='tab-'+k;b.onclick=()=>browse(k);el('#tabs').appendChild(b)
})
function list(){
 const q=el('#q').value.trim().toLowerCase()
 if(q.length>=2&&mode!=='radio'&&!batch)return
 const mark=[batch?batch.key:state.lib,mode,filter,q,mode==='likes'?state.likes:mode==='queue'?state.queue:''].join('|')
 if(mark===seen){
  document.querySelectorAll('main .row').forEach(markCurrent)
  return
 }
 seen=mark
 let rows=mode==='queue'?(state.queue||[]).map(selected).filter(Boolean):tracks.filter(t=>
  mode==='likes'?(state.likes||[]).includes(t.id):mode==='artist'?t.artist===filter:t.kind===mode||t.mood===mode)
 if(batch)rows=batch.tracks
 put('heading',batch?(batch.offline?'Без сети · на устройстве':'Поиск · '+rows.length):groups[mode]||filter||'Очередь')
 for(const k in groups)el('#tab-'+k).classList.toggle('active',!batch&&mode===k)
 const root=el('main');root.textContent=''
 rows.filter(t=>batch||[t.title,t.artist,t.album].join(' ').toLowerCase().includes(q)).forEach(t=>{
  const b=document.createElement('button');b.className='row'+(t.id===state.id?' current':'')
  b.innerHTML='<i></i><span><strong></strong><small></small></span><em></em>'
  b.querySelector('i').textContent=t.id===state.id?'∿':t.title.slice(0,1)
  b.querySelector('strong').textContent=t.title;b.querySelector('small').textContent=[t.artist,t.album].filter(Boolean).join(' · ')
  b.dataset.codec=t.codec+(t.bits?' '+t.bits+'/'+(t.hz/1000):'')
  b.dataset.id=t.id;markCurrent(b);b.onclick=()=>request(batch?'choose':'play',t.id);root.appendChild(b)
 })
 if(!root.children.length)root.textContent=batch?'Нет доступных записей. Проверьте формат и запрос.':mode==='usb'?'Подключите USB и нажмите USB снова':'Здесь пока нет треков'
}
let batch=null,searchSeq=0,searchTimer,abort
const query=()=>el('#q').value.trim()
function cancelSearch(){
 clearTimeout(searchTimer);searchSeq++;batch=null;seen=''
 if(abort)abort.abort()
}
function search(){
 cancelSearch()
 const seq=searchSeq,q=query(),format=el('#format').value
 if(q.length<2||mode==='radio'){list();return}
 put('heading','Ищу…')
 el('main').textContent=''
 searchTimer=setTimeout(async()=>{
  const ctrl=abort=new AbortController()
  const timeout=setTimeout(()=>ctrl.abort(),26000)
  try{
   const r=await fetch('/search',{method:'POST',headers:{'X-Music':'1','X-Player':token},body:JSON.stringify({q,format}),signal:ctrl.signal})
   const result=await r.json()
   if(seq!==searchSeq)return
   if(!r.ok)throw Error()
   batch=result;seen='';list()
  }catch(e){
   if(seq===searchSeq)put('heading','Не удалось найти. Повторите поиск')
  }finally{clearTimeout(timeout)}
 },390)
}
el('#q').oninput=search
el('#format').onchange=search
el('#label').onclick=()=>{
 const t=state.activeTrack||selected(state.id),other=t&&(state.formats||[]).find(v=>v!==t.codec)
 if(other)request('quality',t.id,null,other)
}

function show(s){
 if(s.tracks)tracks=s.tracks
 state=s;const t=s.activeTrack||selected(s.id)
 put('status','● BMW · iDrive')
 put('title',t?t.title:'Что включить?');put('artist',t?t.artist:'Выберите музыку ниже')
 const other=t&&(s.formats||[]).find(c=>c!==t.codec)
 el('#label').disabled=!other||!['playing','paused'].includes(s.phase)
 put('label',s.label+(s.phase==='loading'?' · '+s.progress+'%':t?' · '+t.codec+(t.bits?' '+t.bits+'/'+(t.hz/1000):'')+(other?' → '+other:''):''))
 put('pos',time(s.position));put('total',t&&t.kind==='radio'?'Эфир':time(s.total))
 el('progress').value=s.total?Math.min(1,s.position/s.total):0
 const pausable=s.phase==='playing'||(s.phase==='loading'&&!s.pendingPause)
 el('#toggle').innerHTML=pausable?pause:play
 el('#toggle').setAttribute('aria-label',pausable?'Пауза':'Старт')
 el('#like').classList.toggle('liked',s.likes.includes(s.id))
 el('#like').disabled=!t||t.kind==='phone';el('#seed').disabled=!t||t.kind==='radio'
 put('notice',s.error||(s.update?'Доступна версия '+s.update+' · Откройте Store в BMW':''))
 list()
}
async function request(op,id,file,codec){
 if(busy&&!op)return
 if(!token){el('#linkForm').hidden=false;put('status','Нет связи');put('notice','Откройте QR в BMW и отсканируйте его камерой телефона.');return}
 const seq=++opSeq;busy=true
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),file?160000:11000)
 try{
  const headers={'X-Music':'1','X-Player':token}
  if(file){headers['X-Name']=encodeURIComponent(file.name);put('notice','Передаю FLAC в BMW…')}
  let votes=op==='mix'?taste:{}
  const old=state
  const r=await fetch(file?'/file':op?'/action':'/state',{method:'POST',headers,signal:ctrl.signal,body:file||JSON.stringify(Object.assign({rev:state.rev,playId:state.playId,lib:state.lib,op,id,mode:codec||mode,key:batch&&batch.key},votes))})
  if(seq!==opSeq)return
  if(r.status===401){token='';el('#linkForm').hidden=false;localStorage.removeItem('bmw');put('notice','Нужен новый QR с экрана BMW');put('status','Нет связи');return}
  const data=await r.json()
  if(seq!==opSeq)return
  if(r.ok){
   if(op==='like'||op==='next'&&old.position<30000&&old.phase==='playing'){
    const track=old.id
    taste.skipped=taste.skipped.filter(k=>k!==track)
    if(op==='next')taste.skipped.unshift(track)
    else{
     taste.liked=taste.liked.filter(k=>k!==track)
     if(data.likes.includes(track))taste.liked.unshift(track)
    }
    taste.skipped=taste.skipped.slice(0,20);taste.liked=taste.liked.slice(0,50)
    localStorage.setItem('taste',JSON.stringify(taste))
   }
   show(data)
   if(op&&data.phase==='loading')setTimeout(()=>request(),260)
  }else{
   if(r.status===409&&data.state){seen='';show(data.state)}
   put('notice',data.error||'Проверьте подключение')
 }
 }catch(e){put('status','Восстанавливаю связь…')}
 finally{clearTimeout(timer);if(seq===opSeq)busy=false}
}
el('#toggle').onclick=()=>{
 const op=state.phase==='loading'?(state.pendingPause?'resume':'pause'):
  state.phase==='playing'?'pause':state.phase==='paused'?'resume':'toggle'
 return request(op,state.id)
}
for(const op of ['prev','next','like','mix'])el('#'+op).onclick=()=>request(op,op==='like'?state.id:undefined)
el('#line').onclick=()=>browse('queue')
el('#seed').onclick=()=>request('mix',state.id)
el('#artist').onclick=()=>{const t=selected(state.id);if(t)browse('artist',t.artist)}
el('#file').onchange=async e=>{
 const f=e.target.files[0];if(!f)return
 if(f.size>48*1024*1024)put('notice','Выберите FLAC до 48 МБ')
 else await request('upload','',f)
 e.target.value=''
}
el('#linkForm').onsubmit=async e=>{
 e.preventDefault()
 const input=el('#pairUrl'),value=input.value.trim()
 input.value=''
 try{
  const link=new URL(value)
  const code=new URLSearchParams(link.hash.slice(1)).get('pair')
  if(link.origin!==location.origin||!/^[a-f0-9]{48}$/.test(code||''))throw Error()
  const r=await fetch('/pair',{method:'POST',headers:{'X-Music':'1'},body:JSON.stringify({code})})
  if(!r.ok)throw Error()
  token=(await r.json()).key
  localStorage.setItem('bmw',token)
  el('#linkForm').hidden=true
  await request()
 }catch(e){put('notice','Проверьте ссылку или откройте новый QR в BMW')}
}
async function boot(){
 const code=new URLSearchParams(location.hash.slice(1)).get('pair')
 if(code){
  history.replaceState(null,'','/')
  try{
   const r=await fetch('/pair',{method:'POST',headers:{'X-Music':'1'},body:JSON.stringify({code})})
   if(r.ok){token=(await r.json()).key;localStorage.setItem('bmw',token)}
  }catch(e){put('notice','Обновите QR на экране машины')}
 }
 await request()
 setInterval(()=>{if(token&&!document.hidden)request()},1300)
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)request()})
}
boot()
</script></body></html>`;
