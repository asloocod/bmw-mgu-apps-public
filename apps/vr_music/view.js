'use strict';
const white='#fff7f4',muted='#b3b3c2',peach='#ffab84',bg='#0f1015';
function type(c,text,x,y,size,color,limit,bold,align){
    const opt={font:bold?'bold':'label',literal:true,align:align||'left'};
    let s=String(text||'').slice(0,100);
    if(limit&&c.textWidth(s,size,opt)>limit){
        while(s.length>1 && c.textWidth(s+'…',size,opt)>limit)s=s.slice(0,-1);
        s=s.trim()+'…';
    }
    c.text(s,x,y,size,color,opt);
}
const clock=n=>Math.floor(n/60000)+':'+('0'+Math.floor(n/1000)%60).slice(-2);
function bars(c,cx,cy,scale,color){
    [22,49,78,39,60,28,14].forEach((h,i)=>{
        c.roundRect(cx+(i-3)*14*scale-4*scale,cy-h*scale/2,8*scale,h*scale,4*scale,color);
    });
}
function icon(c){
    c.clear('#101116');
    c.card(0,0,140,140,29,[[0,'#4b2141'],[1,'#170e24']]);
    bars(c,70,70,1.1,peach);
    return c;
}
function cover(c,t){
    const palettes={drive:['#a34c39','#301133'],focus:['#24645d','#171633'],night:['#514699','#26173d'],
        energy:['#aa335c','#451143'],radio:['#275f82','#171835']};
    const p=palettes[t&&(t.mood||t.kind)]||['#872853','#250f28'];
    c.card(40,40,440,440,34,[[0,p[0]],[1,p[1]]]);
    c.circle(260,225,154,'#140f2780');
    for(let i=0;i<13;i++)c.arc(260,225,71+6*i,72.5+6*i,0,360,'#ffffff28');
    c.circle(260,225,61,peach);
    c.circle(260,225,12,bg);
    for(let j=0;j<23;j++){
        const points=[];
        for(let x=0;x<=440;x+=5)points.push([40+x,305+Math.sin(x/66+j*.075)*58+Math.cos(x/44-j*.045)*19+j*3.3]);
        c.polyline(points,1.65,j<12?'#ff6d86':'#ffb884');
    }
    bars(c,94,94,.62,white);
    type(c,t&&t.kind==='radio'?'LIVE':'ZHENECHEK',445,446,22,white,250,true,'right');
}
function player(c,p,count){
    const t=p.current(),s=p.state(),live=t&&t.kind==='radio',playing=s.phase==='playing',loading=s.phase==='loading';
    c.clear(bg);cover(c,t);
    const badge=!t?'iDrive 7':loading?'Загрузка':s.phase==='error'?'Ошибка':t.codec+(t.bits?'   '+t.bits+' / '+t.hz/1000:'');
    c.roundRect(546,52,235,54,25,'#402b28');
    type(c,badge,664,89,27,peach,216,true,'center');
    type(c,t?s.label:'Zhenechek music',811,90,32,muted,440);
    if(count)type(c,'Пульты · '+count,1510,90,27,muted,210,false,'right');
    type(c,t?t.title:'Моя волна',543,204,72,white,975,true);
    type(c,t?[t.artist,t.album].filter(Boolean).join('   /   '):'Нажмите «Старт», чтобы слушать',547,273,39,muted,975);
    const ratio=loading?s.progress/100:s.total?Math.min(1,s.position/s.total):0;
    c.roundRect(548,330,967,10,5,'#353640');
    if(ratio)c.roundRect(548,330,Math.max(10,967*ratio),10,5,peach);
    type(c,loading?'Загрузка '+s.progress+'%':clock(s.position),548,386,27,muted);
    type(c,live?'Эфир':clock(s.total),1516,386,27,muted,190,false,'right');
    const text=s.error||(s.update?'Версия '+s.update+' доступна в Store':playing?'Сейчас играет':
        loading?'Подключаюсь…':s.phase==='paused'?'Пауза':t?'Остановлено':'Каталог, радио и USB в разделе «Музыка»');
    if(playing)bars(c,576,452,.51,peach);
    type(c,text,playing?625:547,464,31,s.error?'#ff938d':peach,765,true);
    if(s.queue.length)type(c,(p.index+1)+' / '+s.queue.length,1515,464,29,muted,160,false,'right');
    return c;
}
function pairing(c,r,confirm){
    c.clear(bg);
    const link=r.link();
    if(link){
        const Q=require('./qrcodegen').QrCode;
        const code=Q.encodeText(link,Q.Ecc.MEDIUM),u=Math.floor(454/(code.size+8)),margin=260-Math.floor(u*code.size/2);
        c.roundRect(30,30,460,460,24,'#ffffff');
        for(let y=0;y<code.size;y++)for(let x=0;x<code.size;x++)if(code.getModule(x,y))c.fillRect(margin+x*u,margin+y*u,u,u,'#000000');
    }else bars(c,260,260,3.3,peach);
    type(c,'ПУЛЬТ   /   WI-FI',556,90,29,peach,760,true);
    type(c,confirm?'Забыть все телефоны?':!r.address?'Нужна сеть Wi-Fi':link?'Подключить телефон':'Пульты BMW',552,190,63,white,975,true);
    type(c,confirm?'Нажмите «Забыть все» повторно.':!r.address?'Подключите Wi-Fi и нажмите «Сеть».':
        link?'1. Подключитесь к Wi-Fi машины.':'Для подключения нажмите «Новый QR».',557,273,38,white,990);
    type(c,link?'2. Наведите камеру на QR на стоянке.':'Сохранено · '+r.keys.length+'      В сети · '+r.count(),557,341,38,white,990);
    type(c,link?'Код действует две минуты и только один раз.':r.address||'iPhone  /  Android',557,432,30,muted,977);
    return c;
}
module.exports={player,pairing,icon};
