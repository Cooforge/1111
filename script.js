(()=>{'use strict';
const $=i=>document.getElementById(i),D=Math.PI/180,TAU=Math.PI*2,SEGS=60,STEP=.72,RG=[30,60,120,240,480];
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),pad=n=>String(n).padStart(2,'0');
const S={on:0,pause:0,el:0,dist:0,disp:0,tgt:0,v:0,sp:0,max:0,steps:0,fix:null,fixT:0,aT:0,kf:null,o:null,px:0,py:0,trail:[],hd:0,sh:null,gh:null,
  still:0,stS:0,gap:0,am:0,gm:0,sens:0,stT:[],lastStep:0,up:0,rng:30,rngT:0,ms:25};
const T=(id,v)=>{const e=$(id);if(e._v!==v){e._v=v;e.textContent=v}};
const setC=(id,tid,s,t)=>{const c=$(id);if(c.dataset.s!==s)c.dataset.s=s;T(tid,t)};
const setG=(s,t)=>setC('cGps','tGps',s,t),setN=(s,t)=>setC('cSen','tSen',s,t);
let tt;const toast=m=>{const e=$('toast');e.textContent=m;e.classList.add('on');clearTimeout(tt);tt=setTimeout(()=>e.classList.remove('on'),3500)};
const hav=(a,b)=>{const p=(b.lat-a.lat)*D,l=(b.lon-a.lon)*D,x=Math.sin(p/2)**2+Math.cos(a.lat*D)*Math.cos(b.lat*D)*Math.sin(l/2)**2;return 12742000*Math.asin(Math.sqrt(x))};
const proj=p=>[(p.lon-S.o.lon)*D*6371000*Math.cos(S.o.lat*D),(p.lat-S.o.lat)*D*6371000];
const fmt=ms=>{const s=Math.floor(ms/1000),h=Math.floor(s/3600),m=Math.floor(s%3600/60);return(h?h+':'+pad(m):m)+':'+pad(s%60)};
const still=()=>S.still&&S.v<1.2;

/* ---------- Gauge ---------- */
const NS='http://www.w3.org/2000/svg',segs=[];
for(let i=0;i<SEGS;i++){const a=(135+270*i/(SEGS-1))*D,l=document.createElementNS(NS,'line');
  l.setAttribute('x1',100+76*Math.cos(a));l.setAttribute('y1',100+76*Math.sin(a));l.setAttribute('x2',100+88*Math.cos(a));l.setAttribute('y2',100+88*Math.sin(a));
  l.setAttribute('stroke','hsl('+(125-125*i/(SEGS-1))+' 95% 55%)');$('seg').appendChild(l);segs.push(l)}
let lit=-1;

/* ---------- GPS (Kalman + chống rung + Doppler) ---------- */
let wid=null;
function startGps(){
  if(!navigator.geolocation){setG('bad','GPS: không hỗ trợ');return}
  if(wid!=null)navigator.geolocation.clearWatch(wid);
  setG('ok','GPS: đang tìm…');
  wid=navigator.geolocation.watchPosition(onPos,e=>{
    if(e.code===1){setG('bad','GPS: bị chặn');toast('Hãy cho phép vị trí cho trang này')}
    else if(e.code===2){setG('bad','GPS: tắt');toast('Hãy bật GPS (Dịch vụ vị trí) trên thiết bị')}
    else setG('ok','GPS: đang tìm…')},{enableHighAccuracy:true,maximumAge:0,timeout:15000});
}
function onPos(p){
  const c=p.coords,now=performance.now(),acc=c.accuracy||99;
  setG(acc<=15?'good':acc<=40?'ok':'bad','GPS ±'+Math.round(acc)+' m');
  if(!S.on||acc>40)return;
  let k=S.kf;
  if(!k)k=S.kf={lat:c.latitude,lon:c.longitude,v:acc*acc,t:p.timestamp};
  else{const dt=p.timestamp-k.t,q=still()?.25:clamp(1.2+S.v*.7,2,9);
    if(dt>0){k.v+=dt*q*q/1000;k.t=p.timestamp}
    const K=k.v/(k.v+acc*acc);k.lat+=K*(c.latitude-k.lat);k.lon+=K*(c.longitude-k.lon);k.v*=1-K}
  const cur={lat:k.lat,lon:k.lon};
  if(!S.o)S.o={lat:cur.lat,lon:cur.lon};
  const xy=proj(cur);
  S.fixT=now;
  if(!S.fix){S.fix=cur;S.aT=now;S.px=xy[0];S.py=xy[1];S.trail.push(xy);return}
  const dt=Math.max(.05,(now-S.aT)/1000),ds=c.speed!=null&&c.speed>=0?c.speed:null,quiet=still()||(ds!=null&&ds<.3);
  let d=hav(S.fix,cur);
  if(quiet&&d<Math.max(.8,acc*.3))d=0;
  if(d>0&&S.gap>0){const g=Math.min(d,S.gap);d-=g;S.gap-=g}
  let vm=ds!=null?ds:d/dt;if(d===0&&quiet)vm=0;
  if(vm>80||d/dt>90)return;
  if(c.heading!=null&&!isNaN(c.heading)&&vm>1.2)S.gh=c.heading;
  S.v+=(vm-S.v)*(1-Math.exp(-dt/.35));
  if(d>0||S.pause){
    if(!S.pause)S.dist+=d;
    S.fix=cur;S.aT=now;S.px=xy[0];S.py=xy[1];
    const t=S.trail[S.trail.length-1];
    if(!t||Math.hypot(xy[0]-t[0],xy[1]-t[1])>=1.5){S.trail.push(xy);if(S.trail.length>3000)S.trail=S.trail.filter((_,i)=>i%2===0)}
  }
}

/* ---------- Gia tốc + con quay + la bàn ---------- */
function onMot(e){
  const a=e.acceleration&&e.acceleration.x!=null?e.acceleration:null,g=e.accelerationIncludingGravity;
  const m=a?Math.hypot(a.x,a.y,a.z):(g&&g.x!=null?Math.abs(Math.hypot(g.x,g.y,g.z)-9.81):null);if(m==null)return;
  const r=e.rotationRate,w=r?Math.hypot(r.alpha||0,r.beta||0,r.gamma||0):0,t=performance.now();S.sens=t;
  S.am+=(m-S.am)*.2;S.gm+=(w-S.gm)*.2;
  if(S.am<.15&&S.gm<5){S.stS=S.stS||t}else S.stS=0;
  S.still=!!S.stS&&t-S.stS>800;
  if(m>1.3&&!S.up&&t-S.lastStep>280&&S.v<3.5){
    S.up=1;S.lastStep=t;S.steps++;
    if(S.on&&!S.pause&&t-S.fixT>3000){S.dist+=STEP;S.gap+=STEP;S.stT.push(t);const h=S.hd*D;S.px+=Math.sin(h)*STEP;S.py+=Math.cos(h)*STEP}
  }else if(m<.6)S.up=0;
}
function onOri(e){
  let h=null;
  if(typeof e.webkitCompassHeading==='number')h=e.webkitCompassHeading;
  else if(e.alpha!=null&&(e.absolute||e.type==='deviceorientationabsolute'))h=360-e.alpha;
  if(h!=null)S.sh=(h+((screen.orientation&&screen.orientation.angle)||0)+360)%360;
}
async function sensors(){
  const ps=[window.DeviceMotionEvent,window.DeviceOrientationEvent].filter(E=>E&&typeof E.requestPermission==='function').map(E=>E.requestPermission().catch(()=>'denied'));
  const r=await Promise.all(ps);
  addEventListener('devicemotion',onMot);addEventListener('deviceorientationabsolute',onOri);addEventListener('deviceorientation',onOri);
  if(r.includes('denied'))setN('bad','Cảm biến: bị chặn');else setN('ok','Cảm biến: chờ…');
}

/* ---------- Bản đồ la bàn ---------- */
const cv=$('map'),cx=cv.getContext('2d');let W=0;
function rs(){const r=cv.getBoundingClientRect(),d=devicePixelRatio||1;W=r.width;cv.width=cv.height=Math.round(W*d);cx.setTransform(d,0,0,d,0,0)}
new ResizeObserver(rs).observe(cv);
function drawMap(){
  const r=W/2;cx.clearRect(0,0,W,W);cx.save();cx.beginPath();cx.arc(r,r,r-1,0,TAU);cx.clip();
  cx.strokeStyle='rgba(255,255,255,.12)';cx.lineWidth=1;
  [.33,.66,1].forEach(k=>{cx.beginPath();cx.arc(r,r,r*k-1,0,TAU);cx.stroke()});
  cx.beginPath();cx.moveTo(r,0);cx.lineTo(r,W);cx.moveTo(0,r);cx.lineTo(W,r);cx.stroke();
  let m=25;for(const p of S.trail)m=Math.max(m,Math.hypot(p[0]-S.px,p[1]-S.py));
  S.ms+=(m-S.ms)*.05;const k=r*.78/S.ms;
  if(S.trail.length>1){cx.beginPath();S.trail.forEach((p,i)=>{const x=r+(p[0]-S.px)*k,y=r-(p[1]-S.py)*k;i?cx.lineTo(x,y):cx.moveTo(x,y)});cx.lineTo(r,r);
    cx.strokeStyle='#22ff88';cx.lineWidth=3.5;cx.lineJoin=cx.lineCap='round';cx.shadowColor='#22ff88';cx.shadowBlur=10;cx.stroke();cx.shadowBlur=0}
  cx.translate(r,r);cx.rotate(S.hd*D);cx.fillStyle='#38bdf8';cx.strokeStyle='#fff';cx.lineWidth=1.5;
  cx.beginPath();cx.moveTo(0,-r*.16);cx.lineTo(r*.11,r*.11);cx.lineTo(0,r*.05);cx.lineTo(-r*.11,r*.11);cx.closePath();cx.fill();cx.stroke();cx.restore();
}

/* ---------- Vòng lặp mượt 60fps ---------- */
let last=performance.now();
function frame(now){
  const dt=Math.min(.1,(now-last)/1000);last=now;
  const run=S.on&&!S.pause,age=(now-S.fixT)/1000,stale=S.on&&age>3;
  if(run)S.el+=dt*1000;
  S.stT=S.stT.filter(t=>now-t<3000);
  if(stale)S.v=S.stT.length*STEP/3;
  else if(still())S.v*=Math.exp(-dt/.25);
  const moving=run&&S.v>.15&&!still();
  let tg=S.dist;
  if(moving&&!stale)tg+=S.v*Math.min(age,1.6);
  if(moving&&tg<S.tgt)tg=S.tgt;
  S.tgt=tg;
  S.disp+=(tg-S.disp)*(1-Math.exp(-dt/.07));
  S.sp+=((run?S.v*3.6:0)-S.sp)*(1-Math.exp(-dt/.12));
  if(S.sp>S.max)S.max=S.sp;
  if(S.sp>S.rng*.92&&S.rng<480)S.rng=RG[RG.indexOf(S.rng)+1];
  else if(S.sp<S.rng*.3&&S.rng>30){S.rngT=S.rngT||now;if(now-S.rngT>4000){S.rng=RG[RG.indexOf(S.rng)-1];S.rngT=0}}else S.rngT=0;
  const f=clamp(S.sp/S.rng,0,1),n=Math.round(f*SEGS);
  if(n!==lit){lit=n;segs.forEach((l,i)=>l.style.opacity=i<n?1:.16)}
  $('nd').setAttribute('transform','rotate('+(135+270*f).toFixed(2)+' 100 100)');
  $('gauge').style.setProperty('--h',(125-125*f).toFixed(0));
  let ht=S.gh!=null&&S.v>1.5?S.gh:S.sh;if(ht==null)ht=S.hd;
  S.hd=(S.hd+(((ht-S.hd+540)%360)-180)*(1-Math.exp(-dt/.12))+360)%360;
  const h=Math.round(S.hd)%360;
  T('tHd',h+'°'+['N','NE','E','SE','S','SW','W','NW'][Math.round(S.hd/45)%8]);
  T('tSp',String(Math.round(S.sp)));T('tMax',String(S.rng));
  T('tDist',S.disp.toFixed(2));T('tKm',(S.disp/1000).toFixed(3)+' km');
  T('tTime',fmt(S.el));T('tAvg',(S.el>1000?S.dist/(S.el/1000)*3.6:0).toFixed(1));T('tMx',S.max.toFixed(1));
  T('tSt',String(S.steps));T('tAm',S.am.toFixed(1));T('tGm',String(Math.round(S.gm)));
  if(S.on){if(age>6)setG('bad','GPS: mất tín hiệu');setN(now-S.sens<2500?'good':(now-S.sens>5000?'bad':'ok'),now-S.sens<2500?'Cảm biến: bật':(now-S.sens>5000?'Cảm biến: không có':'Cảm biến: chờ…'))}
  drawMap();requestAnimationFrame(frame);
}

/* ---------- Điều khiển ---------- */
const ic=n=>'<svg class="ic"><use href="#i-'+n+'"/></svg>';
function upBtn(){$('bPlay').innerHTML=S.pause?ic('play')+'<span>Tiếp tục</span>':ic('pause')+'<span>Tạm dừng</span>';$('pill').hidden=!S.pause}
const fsEl=()=>document.fullscreenElement||document.webkitFullscreenElement;
function upFs(){const f=!!fsEl()||document.body.classList.contains('pfs');$('bFs').hidden=f;$('bXfs').hidden=!f}
function pfs(on){document.body.classList.toggle('pfs',!!on);upFs()}
function enterFs(){const e=document.documentElement,f=e.requestFullscreen||e.webkitRequestFullscreen;
  if(!f){pfs(1);return}try{const p=f.call(e);if(p&&p.catch)p.catch(()=>pfs(1))}catch(_){pfs(1)}}
function exitFs(){if(fsEl())(document.exitFullscreen||document.webkitExitFullscreen).call(document);pfs(0)}
async function lock(){try{S.wl=await navigator.wakeLock.request('screen')}catch(_){}}
async function start(fs){
  if(fs)enterFs();
  S.on=1;S.pause=0;S.fixT=S.aT=performance.now();$('ov').hidden=true;upBtn();
  lock();startGps();await sensors();
}
function reset(){
  Object.assign(S,{el:0,dist:0,disp:0,tgt:0,v:0,sp:0,max:0,steps:0,fix:null,kf:null,o:null,px:0,py:0,trail:[],gap:0,stT:[],ms:25,rng:30,fixT:performance.now()});
  toast('Đã làm lại');
}
function card(){
  const c=document.createElement('canvas');c.width=1080;c.height=1350;const x=c.getContext('2d');
  const g=x.createLinearGradient(0,0,1080,1350);g.addColorStop(0,'#06142b');g.addColorStop(1,'#04210f');x.fillStyle=g;x.fillRect(0,0,1080,1350);
  x.textAlign='center';x.fillStyle='#fff';x.font='700 54px system-ui,sans-serif';x.fillText('GPS Tốc độ · Quãng đường',540,110);
  x.fillStyle='#8ea3c4';x.font='32px system-ui,sans-serif';x.fillText(new Date().toLocaleString('vi-VN'),540,160);
  x.lineCap='round';x.lineWidth=26;
  for(let i=0;i<SEGS;i++){const a=(135+270*i/(SEGS-1))*D;x.strokeStyle='hsl('+(125-125*i/(SEGS-1))+' 95% 55%)';x.globalAlpha=i<S.sp/S.rng*SEGS?1:.18;x.beginPath();x.arc(540,470,230,a-.02,a+.02);x.stroke()}
  x.globalAlpha=1;x.fillStyle='#fff';x.font='italic 800 190px system-ui,sans-serif';x.fillText(Math.round(S.sp),540,510);
  x.fillStyle='#8ea3c4';x.font='40px system-ui,sans-serif';x.fillText('KM/H',540,580);
  x.fillStyle='#33ff99';x.font='italic 800 140px system-ui,sans-serif';x.fillText(S.dist.toFixed(2)+' m',540,820);
  x.fillStyle='#8ea3c4';x.font='34px system-ui,sans-serif';x.fillText('Tổng quãng đường',540,875);
  [['Thời gian',fmt(S.el)],['TB km/h',(S.el>1000?S.dist/(S.el/1000)*3.6:0).toFixed(1)],['Tối đa km/h',S.max.toFixed(1)],['Bước chân',S.steps]].forEach((s,i)=>{
    x.fillStyle='rgba(255,255,255,.08)';x.beginPath();x.roundRect(40+i*255,930,240,130,24);x.fill();
    x.fillStyle='#8ea3c4';x.font='28px system-ui,sans-serif';x.fillText(s[0],160+i*255,975);x.fillStyle='#fff';x.font='700 46px system-ui,sans-serif';x.fillText(s[1],160+i*255,1030)});
  if(S.trail.length>1){let a=1e9,b=-1e9,d=1e9,e=-1e9;S.trail.forEach(p=>{a=Math.min(a,p[0]);b=Math.max(b,p[0]);d=Math.min(d,p[1]);e=Math.max(e,p[1])});
    const k=Math.min(900/Math.max(b-a,1),200/Math.max(e-d,1));x.strokeStyle='#22ff88';x.lineWidth=6;x.lineJoin='round';x.beginPath();
    S.trail.forEach((p,i)=>{const X=540+(p[0]-(a+b)/2)*k,Y=1200-(p[1]-(d+e)/2)*k;i?x.lineTo(X,Y):x.moveTo(X,Y)});x.stroke()}
  return new Promise(r=>c.toBlob(r,'image/png'));
}
async function img(share){
  try{const b=await card();
    if(share&&navigator.canShare){const f=new File([b],'gps-toc-do.png',{type:'image/png'});
      if(navigator.canShare({files:[f]})){await navigator.share({files:[f],title:'GPS Tốc độ',text:'Quãng đường '+S.dist.toFixed(2)+' m'});return}}
    const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='gps-toc-do-'+Date.now()+'.png';document.body.appendChild(a);a.click();a.remove();
    toast(share?'Thiết bị không hỗ trợ chia sẻ ảnh, đã tải xuống':'Đã tải ảnh xuống');
  }catch(e){if(e&&e.name!=='AbortError')toast('Không thể tạo ảnh')}
}
$('bGo').onclick=()=>start(0);$('bGoFs').onclick=()=>start(1);
$('bPlay').onclick=()=>{if(!S.on)return;S.pause=S.pause?0:1;upBtn()};
$('bReset').onclick=reset;$('bSave').onclick=()=>img(0);$('bShare').onclick=()=>img(1);
$('bFs').onclick=enterFs;$('bXfs').onclick=exitFs;
addEventListener('keydown',e=>{if(e.key==='Escape')exitFs()});
document.addEventListener('fullscreenchange',upFs);document.addEventListener('webkitfullscreenchange',upFs);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&S.on)lock()});
rs();upBtn();upFs();requestAnimationFrame(frame);
})();
