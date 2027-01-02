'use strict';
{
const $=i=>document.getElementById(i),esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const usd=c=>((c||0)/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
const p2=n=>String(n).padStart(2,'0');
const day=s=>{const[y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const iso=(y,m,d)=>{const x=new Date(y,m-1,d);return x.getMonth()===m-1&&x.getDate()===d?`${y}-${p2(m)}-${p2(d)}`:''};
const validDay=s=>/^\d{4}-\d\d-\d\d$/.test(s||'');
const today=()=>{const d=new Date();return new Date(d.getFullYear(),d.getMonth(),d.getDate())};
const left=c=>validDay(c.expires)?Math.round((day(c.expires)-today())/864e5):Infinity;
const nice=d=>(d instanceof Date?d:day(d)).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
/* Cards that lose value: a fee on feeFrom and on the same day of each month after it.
   The estimate counts only the fees since the balance was last confirmed. */
const ymdStr=d=>`${d.getFullYear()}-${p2(d.getMonth()+1)}-${p2(d.getDate())}`;
const feeDay=(c,k)=>{const f=day(c.feeFrom),d=new Date(f.getFullYear(),f.getMonth()+k,1);d.setDate(Math.min(f.getDate(),new Date(d.getFullYear(),d.getMonth()+1,0).getDate()));return d};
const hasFee=c=>c.fee>0&&validDay(c.feeFrom)&&c.balance>0;
function feeState(c){if(!hasFee(c))return{est:c.balance,n:0,next:null};const t=today(),as=new Date(c.asOf||0);as.setHours(0,0,0,0);let n=0,k=0,d;
  for(;(d=feeDay(c,k))<=t&&k<1200;k++)if(d>as)n++;
  return{est:Math.max(0,c.balance-n*c.fee),n,next:d,charging:k>0}}
const est=c=>feeState(c).est;
const yearOn=()=>{const d=today();d.setFullYear(d.getFullYear()+1);return ymdStr(d)};
const daysTo=d=>Math.round((d-today())/864e5);
const soon=c=>{const f=feeState(c);return Math.min(left(c),f.next&&f.est>0?daysTo(f.next):Infinity)};
const live=c=>c.balance>0&&left(c)>=0;
const cents=v=>{v=v.trim().replace(/[$,\s]/g,'');return /^(\d{1,7}\.?\d{0,2}|\.\d{1,2})$/.test(v)?Math.round(parseFloat(v)*100):NaN};
const COL=['#c2185b','#1f5fbf','#0e7a5f','#b3450b','#6a35a8','#0b7285','#a3232b','#3d3d46'];
const autoCol=n=>COL[[...n.toLowerCase()].reduce((a,c)=>(a*31+c.charCodeAt(0))>>>0,7)%COL.length];
const CATS=['Food and drink','Groceries','Shopping','Gas and travel','Entertainment','Home','Beauty','Other'];
const ART={ribbon:'Ribbon',dots:'Dots',stripes:'Stripes',waves:'Waves',confetti:'Confetti',check:'Checks',plain:'Plain'};
const HOME='https://giftcardwallet.github.io/',OLD=location.host==='clique0j.github.io'||/[?&]old\b/.test(location.search);
const KEY='giftwallet.v1';
let cards=[],filter='All',editing=null,viewing=null,scanned=null,returning=null;

/* Storage: this device only */
const str=(v,n)=>typeof v==='string'?v.slice(0,n):'';
const httpsUrl=v=>{v=String(v||'').trim();if(!v)return'';if(!/^[a-z]+:/i.test(v))v='https://'+v;try{const u=new URL(v);return u.protocol==='https:'&&u.hostname.includes('.')?u.href:''}catch{return''}};
function clean(c){if(!c||typeof c!=='object'||!str(c.name,60)||!Number.isFinite(c.balance)||c.balance<0)return null;
  return{id:str(c.id,40)||newId(),name:str(c.name,60),cat:str(c.cat,24)||'Other',balance:Math.round(c.balance),expires:validDay(c.expires)?c.expires:'',number:str(c.number,60),pin:str(c.pin,12),url:httpsUrl(str(c.url,300)),note:str(c.note,300),fee:Number.isFinite(c.fee)&&c.fee>0?Math.round(c.fee):0,feeFrom:validDay(c.feeFrom)?c.feeFrom:'',asOf:Number.isFinite(c.asOf)?c.asOf:Number.isFinite(c.updated)?c.updated:0,
  art:Object.hasOwn(ART,c.art)?c.art:'ribbon',color:COL.includes(c.color)?c.color:autoCol(c.name),
  code:c.code&&str(c.code.text,2000)?{text:str(c.code.text,2000),format:str(c.code.format,30)}:null,
  log:Array.isArray(c.log)?c.log.filter(l=>l&&Number.isFinite(l.amt)&&Number.isFinite(l.at)).map(l=>({amt:l.amt,at:l.at,kind:l.kind==='set'?'set':'spent',from:Number.isFinite(l.from)?l.from:0,ff:validDay(l.ff)?l.ff:'',as:Number.isFinite(l.as)?l.as:0})):[],updated:Number.isFinite(c.updated)?c.updated:0}}
const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
let readable=true;
/* Backup status. The saved key opens backup files only; the cards beside it are no more secret than it is. */
const BK='giftwallet.backup';let bk={};try{bk=JSON.parse(localStorage.getItem(BK))||{}}catch{}
const setBk=o=>{bk={...bk,...o};const{key,...rest}=bk;try{localStorage.setItem(BK,JSON.stringify(vault?rest:bk))}catch{}if(vault&&'key'in o)persist()};
/* Passcode lock. With a passcode set, both copies of the wallet and the backup key are stored encrypted (AES-GCM).
   A random key encrypts the data, and a key made from the passcode (PBKDF2) encrypts that random key. */
let vault=null,sealed=false,good=null,chain=Promise.resolve();
/* PREV is a second copy of the wallet. It is used if the main copy is ever damaged or missing. */
const PREV=KEY+'.prev',open1=r=>JSON.parse(r).cards.map(clean).filter(Boolean);let rescued='';
const isV2=t=>{try{const j=JSON.parse(t);return j&&j.v===2&&j.wrap?j:null}catch{return null}};
function read(){if(sealed)return[];if(vault)return cards.slice();let r;try{r=localStorage.getItem(KEY);readable=true}catch(e){readable=false;return[]}
  if(r&&isV2(r)){location.reload();return cards}
  let p=null;try{p=localStorage.getItem(PREV)}catch{}
  if(!r&&!p)return[];try{if(r)return open1(r)}catch{}
  let list=[];rescued='none';try{if(p){list=open1(p);rescued='prev'}}catch{}
  /* An unreadable copy is kept only when there was nothing to recover from. */
  try{if(rescued==='none'&&r)localStorage.setItem(KEY+'.damaged',r);else localStorage.removeItem(KEY+'.damaged');localStorage.setItem(KEY,JSON.stringify({v:1,cards:list}))}catch{}
  return list}
function store(t){try{localStorage.setItem(KEY,t)}catch(e){const old=localStorage.getItem(PREV);if(!old)throw e;localStorage.removeItem(PREV);try{localStorage.setItem(KEY,t)}catch(x){try{localStorage.setItem(PREV,old)}catch{}throw x}}try{localStorage.setItem(PREV,t)}catch{localStorage.removeItem(PREV)}}
/* Encrypted saves run one at a time, in order, and always save the newest state. */
function persist(){const v=vault;return chain=chain.then(async()=>{if(!v||vault!==v)return;const now=cards;try{const iv=crypto.getRandomValues(new Uint8Array(12)),data=await crypto.subtle.encrypt({name:'AES-GCM',iv},v.dk,new TextEncoder().encode(JSON.stringify({cards:now,bkey:bk.key||''})));if(vault!==v)return;store(JSON.stringify({v:2,...v.head,iv:b64(iv),data:b64(data)}));good=now}catch(e){console.warn(e);if(cards===now&&good){cards=good;draw()}toast('This phone could not save the last change. Free some space and try again.')}})}
function write(list){if(sealed)return false;if(vault){cards=list;setBk({dirty:true});persist();draw();return true}
  if(!readable){toast('This browser does not allow the app to save. Turn off private browsing, then open the app again.');return false}
  try{if(isV2(localStorage.getItem(KEY))){location.reload();return false}store(JSON.stringify({v:1,cards:list}));cards=list;setBk({dirty:true});draw();return true}catch(e){toast('This browser would not save. Free some space or turn off private browsing.');return false}}
/* Always merge into what is stored now, in case a second tab changed it. */
const put=c=>{c={...c,updated:Date.now()};const ok=write(read().filter(x=>x.id!==c.id).concat(c));if(ok)navigator.storage?.persist?.().catch(()=>{});return ok};
const del=c=>write(read().filter(x=>x.id!==c.id));
const get=id=>cards.find(c=>c.id===id);
addEventListener('storage',e=>{if(e.key===BK)try{bk=JSON.parse(e.newValue)||{}}catch{}if(e.key===KEY){if(vault||sealed||(e.newValue&&isV2(e.newValue)))location.reload();else{cards=read();draw()}}});

/* Wallet */
const order=(a,b)=>{const x=soon(a),y=soon(b);return x===y?b.balance-a.balance:x<y?-1:1};
const when=c=>{const n=left(c),f=feeState(c);if(live(c)&&f.next&&(f.est<=0||daysTo(f.next)<=n)){if(f.est<=0)return'May be empty';if(f.charging)return`Loses ${usd(c.fee)} a month`;const k=daysTo(f.next);return k===1?'Fees start tomorrow':k<=60?`Fees start in ${k} days`:'Fees start '+nice(f.next)}
  return c.balance<=0?'Used up':n===Infinity?'No expiration':n<0?'Expired':n===0?'Expires today':n===1?'Expires tomorrow':n<=60?`${n} days left`:'Expires '+nice(c.expires)};
const tag=c=>`<span class="when ${live(c)&&(soon(c)<=30||feeState(c).n)?'hot':''}">${esc(when(c))}</span>`;
function draw(){
  nag();if($('movedSum')){const l=cards.filter(live);$('movedSum').textContent=`${cards.length} ${cards.length===1?'card':'cards'} in all, and ${usd(l.reduce((s,c)=>s+est(c),0))} left to spend`}
  const act=cards.filter(live).sort(order),n=act[0];
  $('total').textContent=usd(act.reduce((s,c)=>s+est(c),0));
  const why=c=>{const f=feeState(c);return f.next&&f.est>0&&daysTo(f.next)<=left(c)?(f.charging?'next fee ':'fees start ')+nice(f.next):left(c)===0?'expires today':left(c)===1?'expires tomorrow':'expires '+nice(c.expires)};
  $('next').textContent=!n?'':soon(n)===Infinity?(act.some(c=>est(c)<=0)?'Check the balance of cards marked May be empty.':'None of these cards expires.'):`Use ${n.name} first: ${usd(est(n))}, ${why(n)}.`;
  const used=cards.reduce((t,c)=>t+c.log.reduce((u,l)=>u+(l.kind==='spent'?l.amt:0),0),0);$('stat').hidden=!used;$('stat').textContent=`You have used ${usd(used)} so far. Nice!`;
  const cats=[...new Set(act.map(c=>c.cat))].sort(),old=cards.some(c=>!live(c));
  const all=['All',...cats,...(old?['Used or expired']:[])];if(!all.includes(filter))filter='All';
  $('chips').hidden=all.length<3;
  $('chips').innerHTML=all.map(t=>`<button data-t="${esc(t)}" aria-pressed="${t===filter}">${esc(t)}</button>`).join('');
  const q=$('q').value.trim();$('find').hidden=!cards.length&&!q;
  const hits=q?findCards(q):null,show=hits||(filter==='Used or expired'?cards.filter(c=>!live(c)).sort((a,b)=>b.updated-a.updated):act.filter(c=>filter==='All'||c.cat===filter));
  $('list').innerHTML=!readable?'<div class="empty"><h2>Your cards could not be read</h2><p>Nothing was changed. If this browser is in private mode, open the app in a normal window.</p></div>':
    show.map(c=>`<button class="pass art-${c.art} ${live(c)?'':'off'}" data-id="${esc(c.id)}" style="background:${c.color}"><span class="a"><span class="n">${esc(c.name)}</span><span class="m">${feeState(c).n&&live(c)?"about ":""}${usd(live(c)?est(c):c.balance)}</span></span><span class="b"><span>${esc(c.cat)}</span>${tag(c)}</span><span class="z">${c.number?'Ends in '+esc(c.number.replace(/\s/g,'').slice(-4)):esc(c.note)}</span></button>`).join('')
    ||`<div class="empty">${q?`<h2>No card for ${esc(q)}</h2><p>Some cards work at sister stores. If yours does, add those names to its notes, and it will show up here.</p>`:'<h2>Your wallet is empty</h2><p>Add a card by typing it in or by taking a photo of it. The card that expires first goes on top.</p>'}</div>`;
}
$('chips').onclick=e=>{const b=e.target.closest('[data-t]');if(b){filter=b.dataset.t;draw()}};
/* Finding a card at the store: ignores capitals, accents, spaces and apostrophes, and forgives small typing mistakes. */
const plain=t=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,'and').replace(/[^\p{L}\p{N}]/gu,'');
function slips(a,b,max){let p=[...b].map((_,i)=>i+1);p.unshift(0);for(let i=1;i<=a.length;i++){const n=[i];for(let j=1;j<=b.length;j++)n[j]=Math.min(p[j]+1,n[j-1]+1,p[j-1]+(a[i-1]!==b[j-1]));if(Math.min(...n)>max)return 99;p=n}return p[b.length]}
function findCards(q){const k=plain(q);if(!k)return[];const rank=c=>{const n=plain(c.name);if(n.startsWith(k))return 0;if(c.name.split(/[\s\-&]+/).some(w=>plain(w).startsWith(k)))return 1;if(n.includes(k))return 2;if(plain(c.note).includes(k)||plain(c.cat).startsWith(k))return 3;
    if(k.length>3){const m=k.length>6?2:1;for(const w of[n,...c.name.split(/[\s\-&]+/).map(plain)])for(const d of[0,-1,1])if(w.length>2&&slips(k,w.slice(0,k.length+d),m)<=m)return 4}return 9};
  const L=cards.map(c=>[c,rank(c)+(live(c)?0:20)]).filter(x=>x[1]%20<9),best=L.some(x=>x[1]%20<4);return L.filter(x=>!best||x[1]%20<4).sort((a,b)=>a[1]-b[1]||order(a[0],b[0])).map(x=>x[0])}
const finding=()=>{const on=!!$('q').value||document.activeElement===$('q');document.body.classList.toggle('finding',on);$('qx').hidden=!on};
$('q').oninput=()=>{finding();draw()};$('q').onfocus=()=>{finding();scrollTo(0,0)};$('q').onblur=()=>setTimeout(finding,120);
$('q').onkeydown=e=>{if(e.key!=='Enter')return;e.preventDefault();const b=document.querySelector('.pass');$('q').blur();if($('q').value.trim()&&b)openView(b.dataset.id)};
$('qx').onclick=()=>{$('q').value='';$('q').blur();document.body.classList.remove('finding');$('qx').hidden=true;draw()};
$('list').onclick=e=>{const b=e.target.closest('[data-id]');if(b)openView(b.dataset.id)};

/* Messages close by themselves, on a tap, or when the app comes back after the time is up. */
let tt,until=0;function toast(m,undo,label='Undo'){const t=$('toast'),b=t.lastElementChild,top=[...document.querySelectorAll('dialog[open]')].pop();(top||document.body).append(t);
  t.firstElementChild.textContent=m;b.hidden=!undo;b.textContent=label;t.hidden=false;try{t.showPopover()}catch{}b.onclick=()=>{hideToast();undo&&undo()};t.hidden=false;clearTimeout(tt);const ms=undo?8000:4000;until=Date.now()+ms;tt=setTimeout(hideToast,ms)}
const hideToast=()=>{clearTimeout(tt);try{$('toast').hidePopover()}catch{}$('toast').hidden=true;document.body.append($('toast'))};
$('toast').addEventListener('click',e=>{if(!e.target.closest('button'))hideToast()});
for(const ev of['visibilitychange','pageshow'])addEventListener(ev,()=>{if(!$('toast').hidden&&Date.now()>=until)hideToast()});
for(const d of document.querySelectorAll('dialog'))d.addEventListener('close',()=>{if(d.contains($('toast')))document.body.append($('toast'))});
const err=(i,m)=>{$(i).textContent=m||'';$(i).hidden=!m};
document.addEventListener('click',e=>{if(e.target.closest('[data-close]'))e.target.closest('dialog').close()});

/* Panels: focus goes to the panel itself, never to its first button. Swipe down or tap outside to close. */
for(const d of document.querySelectorAll('dialog')){d.tabIndex=-1;const show=d.showModal;d.showModal=()=>{d.style.transform='';show.call(d);d.focus({preventScroll:true})};
  if(d.id==='lockDlg')continue;
  d.addEventListener('click',e=>{if(e.target!==d||!e.clientX&&!e.clientY)return;const b=d.getBoundingClientRect();if(e.clientY<b.top||e.clientY>b.bottom||e.clientX<b.left||e.clientX>b.right)d.close()});
  let y0=0,x0=0,t0=0,dy=0,on=null;
  d.addEventListener('touchstart',e=>{on=null;if(e.touches.length>1||innerWidth>600||d.scrollTop>0&&e.touches[0].clientY-d.getBoundingClientRect().top>34||e.target.closest('input,textarea,select'))return;y0=e.touches[0].clientY;x0=e.touches[0].clientX;t0=Date.now();dy=0;on=false},{passive:true});
  d.addEventListener('touchmove',e=>{if(on===null)return;const y=e.touches[0].clientY-y0,x=Math.abs(e.touches[0].clientX-x0);if(!on){if(y<-4||x>10&&x>y){on=null;return}if(y<8)return;on=true;d.style.animation='none';d.style.transition='none'}if(e.cancelable)e.preventDefault();dy=Math.max(0,y);d.style.transform=`translateY(${dy}px)`},{passive:false});
  const end=ev=>{if(!on){on=null;return}on=null;const fast=dy/(Date.now()-t0)>.6&&dy>40,shut=ev.type==='touchend'&&(fast||dy>Math.min(140,d.offsetHeight*.3)),calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
    d.style.transition=calm?'none':'transform .18s ease-out';d.style.transform=shut?'translateY(100%)':'';setTimeout(()=>{if(shut)d.close();d.style.transition='';d.style.transform=''},calm?0:180)};
  d.addEventListener('touchend',end);d.addEventListener('touchcancel',end)}
/* Ask before anything is deleted. */
let yes=null;function ask1(title,text,done,label='Delete',no='Keep it'){$('askYes').textContent=label;$('askDlg').querySelector('[data-close]').textContent=no;$('askTitle').textContent=title;$('askText').textContent=text;yes=done;$('askDlg').showModal()}
$('askYes').onclick=()=>{const f=yes;$('askDlg').close();f?.()};$('askDlg').addEventListener('close',()=>yes=null);
const askDelete=(c,done)=>ask1(`Delete ${c.name}?`,live(c)?`It still has ${usd(est(c))} on it. Its number and PIN will be removed from this phone.`:'Its details and history will be removed from this phone.',done);
/* A little celebration. Sound can be turned off, and the iPhone silent switch also mutes it. */
const SND='giftwallet.sound';let sound=true;try{sound=localStorage.getItem(SND)!=='off'}catch{}
$('sound').checked=sound;$('sound').onchange=e=>{sound=e.target.checked;try{localStorage.setItem(SND,sound?'on':'off')}catch{}if(sound)cheer('add')};
let ac;function cheer(kind){try{navigator.vibrate?.(kind==='done'?[20,40,40]:15)}catch{}
  if(sound)try{ac??=new(window.AudioContext||window.webkitAudioContext)();ac.resume?.();(kind==='done'?[523,659,784,1047]:kind==='sad'?[330,262]:[659,880]).forEach((f,i)=>{const o=ac.createOscillator(),g=ac.createGain(),t=ac.currentTime+i*.1;o.type='sine';o.frequency.value=f;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.12,t+.02);g.gain.exponentialRampToValueAtTime(.001,t+.25);o.connect(g).connect(ac.destination);o.start(t);o.stop(t+.3)})}catch{}
  if(kind!=='done'||matchMedia('(prefers-reduced-motion:reduce)').matches)return;
  const w=document.createElement('div');w.className='party';w.setAttribute('aria-hidden','true');w.innerHTML=Array.from({length:36},(_,i)=>`<i style="left:${Math.random()*100}%;background:${COL[i%7]};animation-delay:${Math.random()*.4}s;--r:${Math.random()*720-360}deg"></i>`).join('');const top=[...document.querySelectorAll('dialog[open]')].pop()||document.body;w.popover='manual';top.append(w);try{w.showPopover()}catch{}setTimeout(()=>w.remove(),2400)}

/* One card, opened */
function openView(id){viewing=id;const c=get(id);if(!c)return;
  $('view').innerHTML=`<div class="face art-${c.art}" style="background:${c.color}"><h2 id="v-name">${esc(c.name)}</h2><span class="num">${usd(live(c)?est(c):c.balance)}</span>${tag(c)}${live(c)&&feeState(c).n?`<p class="est">Estimate after ${feeState(c).n} monthly ${feeState(c).n===1?"fee":"fees"}. The last confirmed balance was ${usd(c.balance)}. Check the real balance.</p>`:""}
${c.code||c.number?`<div class="code"><div id="bar"></div>${c.number?`<p class="d">${esc(c.number)}</p>`:''}${c.pin?`<p id="pin"><button type="button" data-v="pin" aria-expanded="false">Show PIN</button></p>`:''}</div>`:''}</div>
${c.code||c.number?`<button class="go wide" data-v="pay">Use at checkout</button>`:""}<div class="grid"><button class="${c.code||c.number?"":"go"}" data-v="bal">Update balance</button>${c.url?`<a class="btn" data-v="check" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">Check online</a>`:''}${c.number?'<button data-v="copy">Copy number</button>':''}<button data-v="edit">Edit</button><button data-v="give">Give to a friend</button><button data-close>Close</button></div>
<dl><dt>Category</dt><dd>${esc(c.cat)}</dd>${c.expires?`<dt>Expires</dt><dd>${nice(c.expires)}</dd>`:''}${c.fee&&c.feeFrom?`<dt>Fee</dt><dd>${usd(c.fee)} a month from ${nice(c.feeFrom)}</dd>`:''}${c.url?`<dt>Balance page</dt><dd>${esc(new URL(c.url).hostname)}</dd>`:''}${c.note?`<dt>Notes</dt><dd>${esc(c.note)}</dd>`:''}</dl>
${c.log.length?`<h3>History</h3><ul id="log">${c.log.map((l,i)=>`<li><span>${l.kind==='set'?`Balance set to ${usd(l.amt)}`:`Spent ${usd(l.amt)}`}, ${nice(new Date(l.at))}</span>${i===c.log.length-1?'<button data-v="undo">Undo</button>':''}</li>`).reverse().join('')}</ul>`:''}`;
  if(!$('viewDlg').open)$('viewDlg').showModal();
  if(c.code)drawCode(c)}
/* Bars are drawn in whole screen pixels, so every bar keeps its exact width and scanners can read it. */
async function codeImage(c,width,tall){const z=await zx(),mk=async k=>{const r=await z.writeBarcode(c.code.text,{format:c.code.format,scale:k,withQuietZones:true});if(!r.image)throw new Error(r.error);const u=URL.createObjectURL(r.image),im=new Image();im.src=u;await im.decode();URL.revokeObjectURL(u);return im};
  const dpr=window.devicePixelRatio||1,one=await mk(1),flat=one.naturalWidth>one.naturalHeight*1.15&&!/QR|Aztec|DataMatrix|PDF417|Maxi/i.test(c.code.format),k=Math.max(1,Math.min(24,Math.floor(width*dpr/one.naturalWidth),flat?99:Math.floor(innerHeight*.66*dpr/one.naturalHeight))),im=await mk(k);
  im.alt='Barcode for this card';const w=im.naturalWidth/dpr;im.style.width=w+'px';im.style.height=flat?tall+'px':w*im.naturalHeight/im.naturalWidth+'px';im.bar=Math.min(w,width)/one.naturalWidth;if(w>width+1){im.style.width='100%';im.style.height=flat?tall+'px':'auto'}return im}
async function drawCode(c){try{const box=$('bar'),im=await codeImage(c,Math.min(box.clientWidth,300),110);if(viewing===c.id)$('bar')?.replaceChildren(im)}catch(e){console.warn('barcode',e)}}
/* Checkout: a large code on white. Closing with "I used this card" asks for the amount, so the balance stays right. */
let wake=null,pinTimer;const pinButton=(box,pin,cls='')=>{const shut=()=>{box.innerHTML='<button type="button" aria-expanded="false">Show PIN</button>';box.firstChild.onclick=open},open=()=>{box.innerHTML='<span class="d"></span> <button type="button" aria-expanded="true">Hide PIN</button>';box.firstChild.textContent='PIN '+pin;box.lastChild.onclick=shut;clearTimeout(pinTimer);pinTimer=setTimeout(()=>{if(box.isConnected)shut()},6e4)};shut();return open};
async function pay(c){$('payName').textContent=c.name;$('payBal').textContent=(feeState(c).n?'about ':'')+usd(est(c));$('payBar').replaceChildren();$('payNum').textContent=c.number;$('payPin').hidden=!c.pin;if(c.pin)pinButton($('payPin'),c.pin);
  $('payTip').textContent=c.code?'Turn up your screen brightness. If the scanner cannot read it, ask the cashier to type in the number.':'Ask the cashier to type in the number.';$('payDlg').showModal();
  navigator.wakeLock?.request('screen').then(w=>{if($('payDlg').open)wake=w;else w.release()}).catch(()=>{});
  await payCode(c)}
/* About a quarter of a millimetre per bar is the least that scanners read well. A phone shows roughly 160 CSS pixels an inch, so longer codes need the phone turned sideways. */
async function payCode(c){if(!c.code)return;try{const box=$('payBar'),im=await codeImage(c,box.clientWidth,innerHeight<500?120:170);if(!$('payDlg').open||viewing!==c.id)return;box.replaceChildren(im);
  const thin=im.bar*25.4/160<.24&&innerWidth<innerHeight;$('payTip').textContent=(thin?'This is a long code. Turn your phone sideways to make it bigger. ':'')+'Turn up your screen brightness. If the scanner cannot read it, ask the cashier to type in the number.'}catch(e){console.warn(e)}}
addEventListener('resize',()=>{if($('payDlg').open){const c=get(viewing);if(c)payCode(c)}});$('payDlg').addEventListener('close',()=>{wake?.release().catch(()=>{});wake=null;$('payPin').replaceChildren()});
$('payUsed').onclick=()=>{const c=get(viewing);$('payDlg').close();if(c)openBal(c)};
async function copy(t){try{await navigator.clipboard.writeText(t);return true}catch{return false}}
$('view').onclick=async e=>{const b=e.target.closest('[data-v]');if(!b)return;const c=get(viewing);if(!c)return;
  const a=b.dataset.v;
  if(a==='pay')pay(c);
  if(a==='bal')openBal(c);
  if(a==='give')giveCard(c);
  if(a==='edit'){$('viewDlg').close();openCard(c)}
  if(a==='pin')pinButton($('pin'),c.pin)();
  if(a==='copy'){const ok=await copy(c.number);b.textContent=ok?'Copied ✓':'Not copied';setTimeout(()=>b.textContent='Copy number',2000);if(!ok)toast('Press and hold the number to copy it.')}
  if(a==='check'){returning=c.id;if(c.number)copy(c.number)}
  if(a==='undo'){const l=c.log.at(-1);if(put({...c,balance:l.from,feeFrom:l.ff||c.feeFrom,asOf:l.as||c.asOf,log:c.log.slice(0,-1)}))openView(c.id)}};
/* Back from the store's balance page: ask for the new figure. */
let wasHidden=false;
document.addEventListener('visibilitychange',()=>{if(document.hidden){wasHidden=true;return}cards=read();draw();
  if(returning&&wasHidden){const c=get(returning);returning=null;if(c&&!$('balDlg').open)openBal(c,true)}wasHidden=false});

function openBal(c,set){viewing=c.id;$(set?'m-set':'m-spent').checked=true;$('balTitle').textContent=c.name;$('balLeft').textContent=(feeState(c).n?'About ':'')+usd(est(c))+' left';$('b-amt').value='';$('usedUp').hidden=c.balance<=0;err('balErr');$('balDlg').showModal();$('b-amt').focus()}
function setBal(kind,a){const c=get(viewing);if(!c)return;
  if(!(kind==='set'?a>=0:a>0))return err('balErr','Enter an amount in dollars, such as 12.50.');
  if(kind==='spent'&&a>est(c))return err('balErr',`Only ${feeState(c).n?'about ':''}${usd(est(c))} should be left. Choose "Balance is now" to correct it.`);
  const n={...c,balance:kind==='set'?a:est(c)-a,asOf:Date.now(),feeFrom:kind==='spent'&&c.fee&&c.feeFrom&&yearOn()>c.feeFrom?yearOn():c.feeFrom,log:[...c.log,{amt:a,at:Date.now(),kind,from:c.balance,ff:c.feeFrom,as:c.asOf}]};
  if(put(n)){$('balDlg').close();if($('viewDlg').open)openView(c.id);const done=!n.balance;cheer(done?'done':'add');toast(done?`🎉 You used all of ${c.name}. Nothing wasted!`:kind==='spent'?`👍 ${usd(n.balance)} left on ${c.name}.`:`${c.name} now has ${usd(n.balance)}.`,()=>{put(c);if($('viewDlg').open)openView(c.id)})}}
$('balForm').onsubmit=e=>{e.preventDefault();setBal($('m-set').checked?'set':'spent',cents($('b-amt').value))};
$('usedUp').onclick=()=>{const c=get(viewing);if(c)est(c)>0?setBal('spent',est(c)):setBal('set',0)};

/* Add and edit */
$('swatches').innerHTML=COL.map((c,i)=>`<label><input type="radio" name="col" value="${c}" aria-label="Color ${i+1}"><span style="background:${c}"></span></label>`).join('');
$('arts').innerHTML=Object.entries(ART).map(([k,n])=>`<label><input type="radio" name="art" value="${k}"><span class="art-${k}"></span>${n}</label>`).join('');
const picked=n=>[...document.getElementsByName(n)].find(x=>x.checked)?.value;
$('looks').innerHTML=Object.entries(looks.list).map(([k,[n,c]])=>`<label><input type="radio" name="look" value="${k}" ${k===looks.get()?'checked':''}><span style="background:${c}"></span>${n}</label>`).join('');
$('looks').onchange=e=>looks.set(e.target.value);
const setCol=c=>{for(const r of document.getElementsByName('col'))r.checked=r.value===c};
let draftId='',saved=false,first='';const formNow=()=>JSON.stringify([...FIELDS.map(i=>$(i).value),picked('col')||'',picked('art')]);
const FIELDS=['f-name','f-bal','f-exp','f-cat','f-newcat','f-num','f-pin','f-url','f-fee','f-ff','f-note'];
function openCard(c){editing=c?c.id:null;draftId=newId();saved=false;autoBal=null;scanned=c?.code||null;guessed='';job++;$('cardForm').reset();
  $('cardTitle').textContent=c?'Edit card':'Add a card';$('cardDel').hidden=!c;
  const cats=[...new Set([...CATS,...cards.map(x=>x.cat)])];
  $('f-cat').innerHTML=cats.map(x=>`<option>${esc(x)}</option>`).join('')+'<option value="+new">New category…</option>';
  $('f-cat').value=c?.cat||'Shopping';$('newCatRow').hidden=true;
  $('f-name').value=c?.name||'';$('f-bal').value=c?(c.balance/100).toFixed(2):'';$('f-exp').value=c?.expires||'';$('f-num').value=c?.number||'';$('f-pin').value=c?.pin||'';$('f-url').value=c?.url||'';$('f-note').value=c?.note||'';$('f-fee').value=c?.fee?(c.fee/100).toFixed(2):'';$('f-ff').value=c?.feeFrom||'';setCol(c?.color);for(const x of document.getElementsByName('art'))x.checked=x.value===(c?.art||'ribbon');first=formNow();
  $('scanMsg').textContent='Take a photo of the back for the barcode and number, then one of the front for the store and amount.';busy(false);err('cardErr');$('more').open=!!c;$('cardDlg').showModal();$('cardDlg').scrollTop=0}
/* A form closed by accident can be brought back. */
$('cardDlg').addEventListener('close',()=>{job++;if(saved||formNow()===first)return;const v=JSON.parse(formNow()),code=scanned,id=editing;
  toast(id?'Changes not saved.':'Card not saved.',()=>{const c=id&&get(id);openCard(c||undefined);FIELDS.forEach((i,k)=>$(i).value=v[k]);setCol(v[FIELDS.length]);for(const x of document.getElementsByName('art'))x.checked=x.value===v[FIELDS.length+1];$('newCatRow').hidden=$('f-cat').value!=='+new';scanned=code;$('more').open=!!(id||$('f-num').value)},'Bring back')});
$('add').onclick=()=>openCard();
const feeDefault=()=>{if(cents($('f-fee').value)>0&&!$('f-ff').value)$('f-ff').value=yearOn()};$('f-fee').onchange=feeDefault;
$('f-cat').onchange=()=>{const n=$('f-cat').value==='+new';$('newCatRow').hidden=!n;if(n)$('f-newcat').focus()};
$('cardForm').onsubmit=e=>{e.preventDefault();if(saved)return;
  const name=$('f-name').value.trim(),bal=cents($('f-bal').value),old=editing&&get(editing),cat=$('f-cat').value==='+new'?$('f-newcat').value.trim():$('f-cat').value,url=httpsUrl($('f-url').value);
  if(!name)return err('cardErr','Enter the store or brand.');
  if(!(bal>=0))return err('cardErr','Enter the balance in dollars, such as 25 or 25.50.');
  const fee=$('f-fee').value.trim()?cents($('f-fee').value):0;if(!(fee>=0)||$('f-ff').validity.badInput||($('f-url').value.trim()&&!url))$('more').open=true;if(!(fee>=0))return err('cardErr','Enter the monthly fee in dollars, such as 2.50, or leave it empty.');feeDefault();
  if($('f-ff').validity.badInput)return err('cardErr','Complete the date when fees start, or clear it.');
  if($('f-exp').validity.badInput)return err('cardErr','Complete the expiration date, or clear it.');
  if(!cat)return err('cardErr','Enter a name for the new category.');
  if($('f-url').value.trim()&&!url)return err('cardErr','Enter the balance page as a web address, such as store.com/balance.');
  const col=[...document.getElementsByName('col')].find(r=>r.checked)?.value||autoCol(name);
  const c=clean({...(old||{}),id:old?.id||draftId,name,cat,balance:bal,expires:$('f-exp').value,number:$('f-num').value.trim(),pin:$('f-pin').value.trim(),url,fee,feeFrom:fee?$('f-ff').value:'',asOf:old&&old.balance===bal?old.asOf:Date.now(),note:$('f-note').value.trim(),color:col,art:picked('art'),code:scanned});
  if(put(c)){saved=true;$('cardDlg').close();if(!old)cheer('add');toast(old?`${name} updated.`:live(c)?`🙂 ${name} added. ${usd(c.balance)} you won't forget.`:`${name} saved under Used or expired.`,old?()=>put(old):null)}};
$('cardDel').onclick=()=>{const c=get(editing);if(c)askDelete(c,()=>{if(del(c)){saved=true;$('cardDlg').close();toast(`${c.name} deleted.`,()=>put(c))}})};

/* Receiving a card: the live camera looks for a friend's code by itself. Nothing is recorded. */
let stream=null,camRun=0,incoming=null;
const camOff=()=>{camRun++;stream?.getTracks().forEach(t=>t.stop());stream=null;$('cam').srcObject=null};
async function receive(){incoming=null;$('recvTitle').textContent="Scan a friend's code";$('recvLive').hidden=false;$('recvGot').hidden=true;const say=m=>$('recvMsg').textContent=m;say('Starting the camera…');if(!$('recvDlg').open)$('recvDlg').showModal();
  const run=++camRun;let st;try{st=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment',width:{ideal:1280},height:{ideal:720}},audio:false})}catch(e){if(run===camRun)say('The camera is not available. Allow camera access when your phone asks, or tap Take a photo instead.');return}
  if(run!==camRun||!$('recvDlg').open){st.getTracks().forEach(t=>t.stop());return}
  stream=st;const v=$('cam');v.srcObject=st;try{await v.play()}catch{}say("Point the camera at the code on your friend's phone. It is read by itself.");
  let z;try{z=await zx()}catch{return say('The code reader did not load. Connect to the internet and try again.')}
  const cv=document.createElement('canvas'),g=cv.getContext('2d',{willReadFrequently:true});let tries=0;
  while(run===camRun&&stream){if(v.videoWidth){const k=Math.min(1,1000/Math.max(v.videoWidth,v.videoHeight));cv.width=v.videoWidth*k;cv.height=v.videoHeight*k;g.drawImage(v,0,0,cv.width,cv.height);
      try{const q=await z.readBarcodes(g.getImageData(0,0,cv.width,cv.height),{formats:['QRCode'],tryHarder:true,maxNumberOfSymbols:1});if(run!==camRun)return;const t=q.find(x=>x.isValid!==false&&x.text)?.text;if(t){const got=readGift(t);if(got)return received(got);say("That code is not a gift card from this app. Ask your friend to open the card and tap Give to a friend.")}}catch(e){console.warn(e)}
      if(++tries===50)say('Still looking. Move closer until the code fills the square, and ask your friend to turn up the brightness.')}
    await new Promise(d=>setTimeout(d,180))}}
function received(c){camOff();incoming=c;$('recvTitle').textContent='Card received ✓';$('recvLive').hidden=true;$('recvGot').hidden=false;const f=$('recvCard');f.className='face art-'+c.art;f.style.background=c.color;f.innerHTML=`<h2>${esc(c.name)}</h2><span class="num">${usd(c.balance)}</span>${tag(c)}`;
  const same=c.number&&cards.some(x=>x.number.replace(/\s/g,'')===c.number.replace(/\s/g,''));$('recvSave').textContent=same?'Add a second copy':'Add to my wallet';
  $('recvNote').textContent=same?'You already have a card with this number.':'Tap Add to my wallet to keep it. Then tell your friend they can remove their copy.';if(!$('recvDlg').open)$('recvDlg').showModal();cheer('add')}
$('recvSave').onclick=()=>{const c=incoming;if(!c)return;incoming=null;if(put({...c,id:newId(),asOf:Date.now(),log:[]})){filter='All';draw();$('recvDlg').close();cheer('done');toast(`🎁 ${c.name} is in your wallet. ${usd(c.balance)} to enjoy!`)}else incoming=c};
$('recv').onclick=()=>{$('cardDlg').close();receive()};
$('recvPhoto').onclick=()=>{$('recvDlg').close();openCard();$('camFile').click()};
$('recvDlg').addEventListener('close',camOff);document.addEventListener('visibilitychange',()=>{if(document.hidden&&stream){camOff();$('recvDlg').close()}});

/* Camera: a photo is read on this device and is never uploaded or kept. */
const load=src=>new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=()=>{s.remove();no(new Error('load '+src))};document.head.append(s)});
let zxP,ocrP,job=0;
const base=new URL('.',document.currentScript.src).href;
const zx=()=>zxP??=(async()=>{await load(base+'vendor/zxing.js');ZXingWASM.prepareZXingModule({overrides:{locateFile:(f,p)=>f.endsWith('.wasm')?base+'vendor/zxing_full.wasm':p+f}});return ZXingWASM})().catch(e=>{zxP=null;throw e});
const ocr=()=>ocrP??=(async()=>{await load(base+'vendor/tesseract.min.js');return Tesseract.createWorker('eng',1,{workerPath:base+'vendor/worker.min.js',corePath:base+'vendor/tesseract-core-simd-lstm.wasm.js',langPath:base+'vendor',gzip:true})})().catch(e=>{ocrP=null;throw e});
const busy=b=>{$('shoot').disabled=$('pick').disabled=b};
$('shoot').onclick=()=>$('camFile').click();$('pick').onclick=()=>$('picFile').click();
$('camFile').onchange=$('picFile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)scan(f)};
const MON=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
function parse(text){const t=text.replace(/[|]/g,' '),out={};
  const lastDay=(y,m)=>new Date(y,m,0).getDate(),yr=y=>y<100?2000+y:y,ok=y=>y>=2020&&y<=2060;
  const near=/(?:exp\w*|valid\s*(?:thru|through|until|to)|good\s*(?:thru|through)|use\s*by)\D{0,14}?/.source;
  const tryDate=s=>{let m;
    if(m=s.match(/\b(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4}|\d{2})\b/)){const y=yr(+m[3]);if(ok(y))return iso(y,+m[1],+m[2])}
    if(m=s.match(/\b([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})\b/i)){const k=MON.indexOf(m[1].toLowerCase());if(k>=0&&ok(+m[3]))return iso(+m[3],k+1,+m[2])}
    if(m=s.match(/\b([a-z]{3})[a-z]*\.?\s+(\d{4})\b/i)){const k=MON.indexOf(m[1].toLowerCase());if(k>=0&&ok(+m[2]))return iso(+m[2],k+1,lastDay(+m[2],k+1))}
    if(m=s.match(/\b(0?[1-9]|1[0-2])\s?\/\s?(\d{4}|\d{2})\b/)){const y=yr(+m[2]);if(ok(y))return iso(y,+m[1],lastDay(y,+m[1]))}
    return''};
  /* Only a date next to words such as "expires" or "valid thru" counts. */
  const k=new RegExp(near,'i').exec(t);if(k)out.expires=tryDate(t.slice(k.index,k.index+60).replace(/\n/g,' '));
  const nums=(t.match(/\d(?:[ \-]?\d){11,29}/g)||[]).map(s=>s.replace(/-/g,' ').trim()).sort((a,b)=>b.replace(/\D/g,'').length-a.replace(/\D/g,'').length);
  if(nums[0])out.number=nums[0];
  let m=t.match(/\b(?:pin|access\s*(?:code|number)|security\s*code)\b[^\d\n]{0,12}\n?\s*(\d{3,8})\b/i);if(m)out.pin=m[1];
  const feeRe=/\$\s?(\d{1,2}(?:\.\d{2})?)\s*(?:usd\s*)?(?:(?:monthly|per month|a month|\/\s?mo\w*|each month)|(?:service|maintenance|inactivity|dormancy)\s+(?:fee|charge))|(?:fee|charge)s?\s+of\s+\$\s?(\d{1,2}(?:\.\d{2})?)/i,fm=t.match(feeRe);if(fm)out.fee=(+(fm[1]||fm[2])).toFixed(2);
    /* Photos often add a space after a dot, which would cut the address short. */
  m=t.replace(/([a-z0-9\-]\.)[ \t]+(?=(?:[a-z0-9\-]+\.)*(?:com|net|org|co|us|ca)\b)/gi,'$1').match(/\b(?:https?:\/\/)?((?:[a-z0-9\-]+\.)+(?:com|net|org|co|us|ca))(\/[\w\-\/.]*)?/i);if(m)out.url=(m[1]+(m[2]||'')).replace(/[.]+$/,'').toLowerCase();
  return out}
/* The balance is often printed large and alone, so it is read in "scattered text" mode.
   The tallest dollar amount wins. Fees and limits are skipped. If two different amounts are about as tall, such as "$25 to $500", it stays empty. */
function amount(data,width,fee){const w=data.words||[],all=[];w.forEach((x,i)=>{let t=x.text,c=x.confidence,after=i+1;if(t==='$'&&w[i+1]){t+=w[i+1].text;c=Math.min(c,w[i+1].confidence);after++}
    const m=/^\$(\d{1,4}(?:\.\d{2})?)[.,]?$/.exec(t);if(!m||c<65||!+m[1])return;const v=(+m[1]).toFixed(2),h=x.bbox.y1-x.bbox.y0;
    const near=w.filter(y=>y!==x&&Math.abs(y.bbox.y0+y.bbox.y1-x.bbox.y0-x.bbox.y1)<h*2).map(y=>y.text).join(' ')+' '+w.slice(Math.max(0,i-4),after+4).map(y=>y.text).join(' ');
    if(/fee|charge|month|minimum|maximum|up to/i.test(near)&&h<width*.05||v===fee&&h<width*.05)return;all.push({v,h:h/width})});
  all.sort((a,b)=>b.h-a.h);const top=all[0];return top&&!all.some(x=>x.v!==top.v&&x.h>top.h*.75)?top:null}
/* Turns any letters, light on dark or dark on light, into dark letters on white by comparing each point with its surroundings. */
function boost(c){const W=c.width,H=c.height,g=c.getContext('2d',{willReadFrequently:true}),im=g.getImageData(0,0,W,H),p=im.data,R=Math.round(W/9),S=new Float64Array((W+1)*(H+1)),gain=new Uint8ClampedArray(W*H);
  for(let ch=0;ch<3;ch++){for(let y=0;y<H;y++){let row=0;for(let x=0;x<W;x++){row+=p[(y*W+x)*4+ch];S[(y+1)*(W+1)+x+1]=S[y*(W+1)+x+1]+row}}
    for(let y=0;y<H;y++){const a=Math.max(0,y-R),b=Math.min(H,y+R+1);for(let x=0;x<W;x++){const l=Math.max(0,x-R),q=Math.min(W,x+R+1),m=(S[b*(W+1)+q]-S[a*(W+1)+q]-S[b*(W+1)+l]+S[a*(W+1)+l])/((b-a)*(q-l)),d=Math.abs(p[(y*W+x)*4+ch]-m);if(d>gain[y*W+x])gain[y*W+x]=d}}}
  for(let i=0;i<W*H;i++){const v=255-Math.max(0,gain[i]-22)*3.2;p[i*4]=p[i*4+1]=p[i*4+2]=v}g.putImageData(im,0,0)}
/* Large print is read several times in different ways. An amount is used only when two readings agree and none of them outvotes it. */
function agree(list){const n={};for(const a of list)(n[a.v]??=[]).push(a);const r=Object.values(n).sort((a,b)=>b.length-a.length);const d=v=>String(+v).replace('.',''),T=r[0];if(!T||T.length<2)return null;
  /* Digits at the end are easily lost: $2 and $25. A longer reading that starts the same way beats a shorter one if seen twice, and otherwise leaves it empty. */
  const L=r.filter(x=>x!==T&&d(x[0].v).startsWith(d(T[0].v))&&+x[0].v>+T[0].v).sort((a,b)=>b.length-a.length)[0];if(L)return L.length>1?L[0]:null;
  return !r[1]||r[1].length<T.length?T[0]:null}
/* The longest name read the same way twice wins. Failing that, the longest reading that contains another one, since letters get lost at the ends. */
function pickName(list){const k=t=>t.toLowerCase().replace(/[^\p{L}\p{N}]/gu,''),L=[...list].sort((a,b)=>b.length-a.length);for(const a of L)if(list.filter(b=>k(a)===k(b)).length>1)return a;for(const a of L)if(list.filter(b=>b&&k(a).includes(k(b))).length>1)return a;return''}
async function readLarge(w,cv,fee,want){await w.setParameters({tessedit_pageseg_mode:'11'});const A=[],N=[];let looks=0;
  for(const[k,strong]of[[.5,true],[.4,false],[.36,true],[.6,false],[.28,true]]){if((!want.amt||(looks>2&&agree(A)))&&(!want.name||(N.length>2&&pickName(N))))break;
    looks++;const c=document.createElement('canvas');c.width=cv.width*k;c.height=cv.height*k;const g=c.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';g.drawImage(cv,0,0,c.width,c.height);if(strong)boost(c);
    const d=(await w.recognize(c)).data,a=want.amt&&amount(d,c.width,fee),n=want.name&&storeName(d,c.width);if(a)A.push(a);if(n)N.push(n);c.width=0;if(globalThis.__dbg)console.log(JSON.stringify([k,strong,a&&a.v,n]))}
  let name=pickName(N);/* A capital missing at the start means lost letters. */if(/^\p{Ll}/u.test(name)&&/\p{Lu}/u.test(name))name='';return{amt:agree(A),name}}
let autoBal=null;
/* Store name: the largest words on the front, skipping greetings, labels and small print. */
const SKIP=/gift\s*card|e-?gift|\bcards?\b|\btest\b|\bvalue\b|balance|\bpin\b|expir|valid|number|www|\.(com|net|org)|customer|service|\bterms\b|visit|\bcall\b|\bscan\b|check|thank|happy|congrat|birthday|holiday|christmas|enjoy|merry|season|for you|just for|activat|redeem|store credit|voucher/i;
const tidy=t=>t.replace(/[^\p{L}\p{N}&'’.\- ]+/gu,' ').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu,'').replace(/\s+/g,' ').trim().replace(/(^| )([B-HJ-Z]) (?=\p{Ll}{2})/gu,'$1$2');
const nicer=t=>t===t.toUpperCase()&&t.length>4?t.toLowerCase().replace(/(^|[\s\-&])(\p{L})/gu,(m,a,b)=>a+b.toUpperCase()):t;
function storeName(data,W){const L=(data.lines||[]).map(l=>{const w=l.words.filter(x=>x.confidence>=70&&/[\p{L}\p{N}&]/u.test(x.text));
    const t=tidy(w.map(x=>x.text).join(' ')),hs=w.filter(x=>/\p{L}{2}/u.test(x.text)).map(x=>x.bbox.y1-x.bbox.y0);if(!hs.length)return null;
    return{t,h:Math.max(...hs),y0:Math.min(...w.map(x=>x.bbox.y0)),y1:Math.max(...w.map(x=>x.bbox.y1)),c:w.reduce((n,x)=>n+x.confidence,0)/w.length}}).filter(l=>l&&!SKIP.test(l.t)&&!/\d{4}/.test(l.t)&&(l.t.match(/\p{L}/gu)||[]).length>=2&&l.t.length<=40);
  L.sort((a,b)=>b.h-a.h);const a=L[0];if(!a||a.h<W*.02||a.c<75)return'';
  /* A name on two lines: about the same size, one right under the other. */
  const b=L.find(l=>l!==a&&l.h>a.h*.75&&Math.min(Math.abs(l.y0-a.y1),Math.abs(a.y0-l.y1))<a.h*.9);
  return nicer(b?(a.y0<b.y0?a.t+' '+b.t:b.t+' '+a.t):a.t).slice(0,60)}
/* If only the back was read, a store's web address is a fair guess. The front replaces it. */
let guessed='';
function fromUrl(u){const p=String(u||'').replace(/^https?:\/\//,'').split('/')[0].split('.'),n=p.length>1?p[p.length-2]:'';return n.length<3||/gift|balance|card|example/.test(n)?'':n.split('-').filter(Boolean).map(x=>x[0].toUpperCase()+x.slice(1)).join(' ')}
async function scan(file){const my=++job;busy(true);const say=m=>{if(my===job)$('scanMsg').textContent=m};say('Reading the photo…');
  try{
    const bmp=await createImageBitmap(file,{imageOrientation:'from-image'}).catch(()=>{throw new Error('image')});
    const k=Math.min(1,2000/Math.max(bmp.width,bmp.height)),cv=document.createElement('canvas');cv.width=bmp.width*k;cv.height=bmp.height*k;
    const g=cv.getContext('2d',{willReadFrequently:true});g.drawImage(bmp,0,0,cv.width,cv.height);bmp.close();
    let code=null,got={},fail=0,gifted=null;
    try{const r=await(await zx()).readBarcodes(g.getImageData(0,0,cv.width,cv.height),{tryHarder:true,maxNumberOfSymbols:4});
      /* Prefer the card's own code over the shop's 12 or 13 digit product code. */
      const v=r.filter(x=>x.isValid!==false&&x.text),prod=x=>/^(EAN|UPC)/.test(x.format);for(const x of v)gifted??=readGift(x.text);code=v.find(x=>!prod(x)&&!/^https?:/i.test(x.text))||null}catch(e){fail++;console.warn(e)}
    if(my!==job)return;
    const gift=gifted;gifted=null;
    if(gift){cv.width=0;saved=true;$('cardDlg').close();received(gift);return}
    say(code?'Barcode found. Reading the text…':'Reading the text. The first photo takes longer…');
    try{const w=await ocr();await w.setParameters({tessedit_pageseg_mode:'6'});got=parse((await w.recognize(cv)).data.text);if(my===job){
      /* A later photo may correct a balance that an earlier photo filled in, but never one that was typed. */
      const box=$('f-bal'),mine=autoBal&&box.value===autoBal.v,nm=$('f-name'),open=()=>!nm.value||nm.value===guessed;
      /* The name is taken only from a photo of the front: one with no barcode, number or PIN. */
      const want={amt:!box.value||mine,name:open()&&!code&&!got.number&&!got.pin};
      if(want.amt||want.name){const o=await readLarge(w,cv,got.fee||(cents($('f-fee').value)>0?(cents($('f-fee').value)/100).toFixed(2):''),want),a=o.amt;
        if(my===job&&open()){if(o.name){nm.value='';guessed='';got.name=o.name}else if(!nm.value)got.name=guessed=fromUrl(got.url)}
        if(a&&my===job&&(!box.value||(box.value===autoBal?.v&&a.h>autoBal.h))){if(a.v!==box.value)box.value='';got.balance=a.v;autoBal=a}}}}catch(e){fail++;console.warn(e)}
    cv.width=0;if(my!==job)return;
    if(fail===2)throw new Error('engine');
    const found=[],fill=(id,v,n)=>{if(v&&!$(id).value){$(id).value=v;if($(id).closest('#more'))$('more').open=true;found.push(n)}};
    if(code){scanned={text:code.text,format:code.format};found.push('barcode')}
    fill('f-name',got.name,'store');fill('f-num',got.number||(code&&/^[\w ]{6,40}$/.test(code.text)?code.text:''),'card number');
    fill('f-pin',got.pin,'PIN');fill('f-exp',got.expires,'expiration date');fill('f-bal',got.balance,'amount');fill('f-url',got.url,'web address');fill('f-fee',got.fee,'monthly fee');feeDefault();
    say(found.length?`Filled in: ${found.join(', ')}. Check each one against the card.`:'Nothing new could be read. Try again closer, flat and without glare, or type the details.');
  }catch(e){say(e.message==='image'?'That file is not a photo this browser can open.':'The photo reader did not load. Connect to the internet and try again, or type the details.')}
  finally{if(my===job)busy(false)}}

/* Files */
async function save(name,type,text){
  if(window.claude?.use){try{const d=await claude.use('downloads');if(!d)throw 0;await d.save({filename:name,data:text});return true}catch(e){return e?.code==='declined'?null:false}}
  const f=new File([text],name,{type});
  if(matchMedia('(pointer:coarse)').matches&&navigator.canShare?.({files:[f]})){try{await navigator.share({files:[f]});return true}catch(e){return e.name==='AbortError'?null:false}}
  const a=document.createElement('a'),u=URL.createObjectURL(f);a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),6e4);return true}
const before=(date,list)=>list.map(n=>{const d=new Date(date);d.setDate(d.getDate()-n);return{n,d}}).filter(x=>x.d>today());
const ymd=d=>ymdStr(d).replace(/-/g,''),ie=s=>String(s).replace(/[\\;,]/g,'\\$&').replace(/\r?\n/g,'\\n');
function events(c){const out=[];if(validDay(c.expires))for(const{n,d}of before(day(c.expires),[30,7,1]))out.push({id:`${c.id}-${n}`,d,t:`Use ${c.name} gift card`,x:`${usd(est(c))} left. Expires ${nice(c.expires)}.`});
  const f=feeState(c);if(f.next&&!f.charging&&!(validDay(c.expires)&&f.next>=day(c.expires)))for(const{n,d}of before(f.next,[30,7]))out.push({id:`${c.id}-f${n}`,d,t:`Use ${c.name} gift card before fees start`,x:`${usd(est(c))} left. It loses ${usd(c.fee)} a month from ${nice(f.next)}.`});
  return out}
function ics(list){const now=new Date().toISOString().replace(/[-:]|\.\d+/g,'');
  return['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Gift card wallet//EN',...list.flatMap(e=>['BEGIN:VEVENT',`UID:${e.id}@giftwallet`,`DTSTAMP:${now}`,`DTSTART:${ymd(e.d)}T090000`,`DTEND:${ymd(e.d)}T091500`,...(e.rule?[e.rule]:[]),`SUMMARY:${ie(e.t)}`,`DESCRIPTION:${ie(e.x)}`,'BEGIN:VALARM','ACTION:DISPLAY',`DESCRIPTION:${ie(e.t)}`,'TRIGGER:PT0S','END:VALARM','END:VEVENT']),'END:VCALENDAR',''].join('\r\n')}
/* iPhone: a Home Screen app cannot open a calendar file, so Safari opens a small page that can. Only names and dates are passed, after the # sign, which is never sent to a server. */
const isIos=/iPhone|iPad|iPod/.test(navigator.userAgent)||(/Mac/.test(navigator.userAgent)&&navigator.maxTouchPoints>1);
let calFile=null;
async function toCalendar(list,name,text,then){calFile=async()=>{const r=await save(name,'text/calendar',ics(list));if(r){then?.();$('calDlg').close();toast('Open the file to add the alerts to your calendar.')}if(r===false)toast('The file could not be saved here.')};
  if(!isIos)return calFile();
  const d=list.slice(0,150).map(e=>[e.id,ymd(e.d),e.t,e.rule?1:0]);$('calGo').href='add.html#'+btoa(unescape(encodeURIComponent(JSON.stringify(d)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  $('calGo').onclick=()=>{then?.();setTimeout(()=>$('calDlg').close(),400)};$('calText').textContent=text+' On the next page, tap Add to Calendar and pick the calendar you want. Then tap Back to my wallet.';$('calDlg').showModal()}
$('calFile').onclick=()=>calFile?.();
$('remind').onclick=()=>{const l=cards.filter(live).flatMap(events).sort((x,y)=>x.d-y.d);if(!l.length)return toast('No card has an expiration or fee date far enough ahead for an alert.');toCalendar(l,'gift-card-alerts.ics',`${l.length} ${l.length===1?'alert':'alerts'} for your cards, at 9 am.`)};
function monthly(){const d=today(),m=new Date(d.getFullYear(),d.getMonth()+1,Math.min(d.getDate(),28));$('alertDlg').close();
  toCalendar([{id:'monthly-backup',d:m,rule:'RRULE:FREQ=MONTHLY',t:'Back up my gift cards',x:'Open Gift Card Wallet from the Home Screen, tap Menu, then Back up my wallet.'}],'backup-alert.ics','One alert each month to back up your wallet.',()=>setBk({alert:true}))}
$('bkAlert').onclick=$('alertGo').onclick=monthly;
/* Backups: AES-GCM, with a key made from the password by PBKDF2. */
const ITER=600000,b64=u=>{let s='';for(const x of new Uint8Array(u))s+=String.fromCharCode(x);return btoa(s)},un64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function derive(pass,salt,iter){const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(pass.normalize('NFC')),'PBKDF2',false,['deriveBits']);return b64(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:un64(salt),iterations:iter},k,256))}
const aes=(k,use)=>crypto.subtle.importKey('raw',un64(k),'AES-GCM',false,[use]);
async function seal(){const iv=crypto.getRandomValues(new Uint8Array(12)),made=Date.now();
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},await aes(bk.key,'encrypt'),new TextEncoder().encode(JSON.stringify({made,cards:read()})));
  return JSON.stringify({app:'giftwallet',v:2,kdf:'PBKDF2-SHA256',iter:bk.iter,salt:bk.salt,iv:b64(iv),data:b64(data)})}
async function unseal(j,key){const d=await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(j.iv)},await aes(key,'decrypt'),un64(j.data));return JSON.parse(new TextDecoder().decode(d))}
let passDone=null;
function askPass(kind,done,title,hint,min=10){passDone=done;const make=kind==='make';$('passForm').dataset.min=min;$('p-user').value=min===10?'Gift Card Wallet backup':'Gift Card Wallet passcode';
  $('passTitle').textContent=make?'Choose a backup password':'Enter the backup password';
  $('passHint').textContent=make?'Use at least 10 characters, and let your iPhone save it. Nobody can open the backup without it, and it cannot be reset.':'This is the password you chose when you made the backup.';
  if(title){$('passTitle').textContent=title;$('passHint').textContent=hint}
  $('p-one').value=$('p-two').value='';$('p-one').autocomplete=make?'new-password':'current-password';$('p-twoRow').hidden=!make;$('passForm').dataset.make=make?1:'';err('passErr');$('passGo').disabled=false;$('passDlg').showModal()}
$('passForm').onsubmit=async e=>{e.preventDefault();const p=$('p-one').value;if($('passGo').disabled)return;
  if($('passForm').dataset.make){const min=+$('passForm').dataset.min;if(p.length<min)return err('passErr',`Use at least ${min} characters.`);if(p!==$('p-two').value)return err('passErr','The two passwords do not match.')}else if(!p)return err('passErr','Enter the password.');
  err('passErr');$('passGo').disabled=true;
  try{const m=await passDone(p);if(m)err('passErr',m);else $('passDlg').close()}catch(x){console.warn(x);err('passErr','This browser could not do that. Open the app from its https address.')}finally{$('passGo').disabled=false}};
$('passDlg').addEventListener('close',()=>{$('p-one').value=$('p-two').value='';passDone=null});
let ready='';
async function saveBackup(text,direct){const r=await save('gift-card-backup.json','application/json',text);
  if(r===true){setBk({last:Date.now(),dirty:false,later:0});$('fileDlg').close();draw();if(!bk.alert&&!bk.asked){setBk({asked:true});$('alertDlg').showModal()}else toast('Backup saved.')}
  else if(r===false){if(direct){ready=text;$('fileDlg').showModal()}else toast('The file could not be saved here.')}}
async function backup(){if(!cards.length)return toast('There are no cards to back up.');
  if(bk.key)try{return await saveBackup(await seal(),true)}catch(e){console.warn(e);return toast('The backup could not be made here.')}
  newPass()}
const newPass=()=>askPass('make',async p=>{const salt=b64(crypto.getRandomValues(new Uint8Array(16)));setBk({key:await derive(p,salt,ITER),salt,iter:ITER,dirty:true});if(!cards.length)return'';ready=await seal();$('fileDlg').showModal();return''});
$('fileGo').onclick=()=>saveBackup(ready,false);
$('backup').onclick=$('nagBtn').onclick=backup;$('newpass').onclick=newPass;
$('lockNagGo').onclick=()=>$('lockSet').click();$('lockNagNo').onclick=()=>{setBk({noLock:true});draw()};
$('nagNo').onclick=()=>{setBk({later:Date.now()+3*864e5});draw()};
function nag(){$('lockNag').hidden=!!(OLD||vault||sealed||bk.noLock||!bk.last||!cards.some(c=>c.pin||c.number));const days=bk.last?Math.floor((Date.now()-bk.last)/864e5):null,show=cards.length&&bk.dirty!==false&&!(bk.later>Date.now())&&(days===null||days>=7);
  $('nag').hidden=!show||!$('moved').hidden;$('nagText').textContent=days===null?'Your cards are only on this phone. Save a backup so a lost phone does not lose them.':`Your last backup is ${days} days old, and your cards have changed since then.`}
function restoreCards(list,made){const now=read(),m=new Map(now.map(c=>[c.id,c]));let n=0;
  for(const x of list.map(clean)){if(x&&!(m.get(x.id)?.updated>=x.updated)){m.set(x.id,x);n++}}
  if(!n)return toast('Your wallet already has everything in that backup.');
  if(write([...m.values()])){if(!now.length&&made){setBk({last:made,dirty:false});draw()}toast(`${n} ${n===1?'card':'cards'} restored. You now have ${m.size} in all.`,()=>write(now))}}
$('restore').onclick=()=>$('backFile').click();
$('backFile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;let j;
  try{j=JSON.parse(await f.text());if(j.app!=='giftwallet'||!(j.v===1?Array.isArray(j.cards):j.v===2&&[j.salt,j.iv,j.data].every(x=>typeof x==='string')&&j.iter>=1e5&&j.iter<=5e6))throw 0}catch{return toast('That is not a backup from this app.')}
  if(j.v===1)return restoreCards(j.cards,0);
  if(bk.key&&bk.salt===j.salt)try{const d=await unseal(j,bk.key);return restoreCards(d.cards,d.made)}catch{}
  askPass('open',async p=>{const key=await derive(p,j.salt,j.iter);let d;try{d=await unseal(j,key)}catch{return'That password does not open this backup.'}
    if(!bk.key)setBk({key,salt:j.salt,iter:j.iter});$('passDlg').close();restoreCards(d.cards,d.made);return''})};
$('menuBtn').onclick=()=>{$('newpass').hidden=!bk.key;$('lockOff').hidden=!vault;$('lockSet').textContent=vault?'Change my passcode':'Set a passcode';$('lastBackup').textContent=bk.last?`Last backup: ${nice(new Date(bk.last))}.${bk.dirty?' Your cards have changed since then.':''}`:'You have not made a backup yet.';$('menuDlg').showModal()};

/* Passcode: set, change, turn off, unlock */
async function makeVault(pass){const raw=crypto.getRandomValues(new Uint8Array(32)),salt=b64(crypto.getRandomValues(new Uint8Array(16))),iv=crypto.getRandomValues(new Uint8Array(12)),kek=await derive(pass,salt,ITER);
  const wrap=b64(await crypto.subtle.encrypt({name:'AES-GCM',iv},await aes(kek,'encrypt'),raw));return{dk:await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']),head:{salt,iter:ITER,wiv:b64(iv),wrap}}}
async function openVault(j,pass){const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(j.wiv)},await aes(await derive(pass,j.salt,j.iter),'decrypt'),un64(j.wrap)),dk=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
  const d=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(j.iv)},dk,un64(j.data))));
  return{vault:{dk,head:{salt:j.salt,iter:j.iter,wiv:j.wiv,wrap:j.wrap}},cards:d.cards.map(clean).filter(Boolean),bkey:d.bkey}}
const stored=()=>[KEY,PREV].map(k=>{try{return isV2(localStorage.getItem(k))}catch{return null}});
/* True when the passcode opens what is stored now. */
async function passOk(p){for(const j of stored())if(j)try{await openVault(j,p);return true}catch{}return false}
const setLock=()=>askPass('make',async p=>{const list=read(),v=await makeVault(p);await chain;const was=vault;cards=list;good=null;vault=v;await persist();
  if(!good){vault=was;return'The passcode could not be saved. Nothing was changed.'}
  setBk({});try{localStorage.removeItem(KEY+'.damaged')}catch{}draw();$('menuDlg').close();toast('Passcode set. The app asks for it each time it opens.');return''},
  'Choose a passcode','Use at least 6 characters. A short phrase, such as three words, is best if you store PINs. Six digits only stop someone who picks up your phone. Nobody can reset it, so keep your backup and its password.',6);
const wrong='That passcode is not right.';
$('lockSet').onclick=()=>{if(vault)return askPass('open',async p=>{if(!await passOk(p))return wrong;$('passDlg').close();setTimeout(setLock,50);return''},'Enter your current passcode','Then you can choose a new one.',6);
  if(cards.length&&(!bk.last||bk.dirty))return toast('Back up your wallet first. If you forget the passcode, the backup is the only way back.');setLock()};
$('lockOff').onclick=()=>askPass('open',async p=>{if(!await passOk(p))return wrong;await chain;const v=vault;vault=null;try{store(JSON.stringify({v:1,cards}))}catch{vault=v;return'The change could not be saved.'}setBk({});$('menuDlg').close();toast('Passcode turned off.');return''},'Enter your passcode','Your cards will be stored without a passcode.',6);
function lockScreen(){sealed=true;cards=[];draw();$('lockWipe').hidden=true;err('lockErr');$('k-pass').value='';$('lockDlg').showModal();$('k-pass').focus()}
$('lockDlg').addEventListener('cancel',e=>e.preventDefault());
$('lockDlg').addEventListener('close',()=>{if(sealed)$('lockDlg').showModal()});
$('lockForm').onsubmit=async e=>{e.preventDefault();if($('lockGo').disabled)return;const p=$('k-pass').value;if(!p)return err('lockErr','Enter your passcode.');
  err('lockErr');$('lockGo').disabled=true;$('lockGo').textContent='Unlocking…';
  try{const[a,b]=stored();let d=null,fix=false;for(const j of[a,b])if(j&&!d)try{d=await openVault(j,p);fix=j!==a}catch{}
    if(!d)return err('lockErr',wrong);
    vault=d.vault;cards=good=d.cards;if(d.bkey)bk.key=d.bkey;sealed=false;$('k-pass').value='';$('lockDlg').close();draw();if(fix)persist()}
  finally{$('lockGo').disabled=false;$('lockGo').textContent='Unlock'}};
$('lockForgot').onclick=()=>{$('lockWipe').hidden=!$('lockWipe').hidden;$('wipeGo').textContent='Erase this wallet'};
$('wipeGo').onclick=()=>{if($('wipeGo').textContent==='Erase this wallet'){$('wipeGo').textContent='Tap again to erase it';return}for(const k of[KEY,PREV,KEY+'.damaged',BK])localStorage.removeItem(k);location.reload()};
/* Lock again after 5 minutes away. Reloading also clears the cards from memory. */
let leftAt=0;document.addEventListener('visibilitychange',()=>{if(document.hidden)leftAt=Date.now();else if(vault&&leftAt&&Date.now()-leftAt>3e5)chain.then(()=>location.reload())});

/* QR codes */
const TAG='GIFTWALLET1:';
function readGift(t){if(!t.startsWith(TAG))return null;try{const a=JSON.parse(t.slice(TAG.length));return clean({name:a[0],cat:a[1],balance:a[2],expires:a[3],number:a[4],pin:a[5],url:a[6],note:a[7],color:a[8],code:a[9]?{text:a[9],format:a[10]}:null,fee:a[11],feeFrom:a[12],art:a[13]})}catch{return null}}
async function showQr(title,text,data,link){$('qrTitle').textContent=title;$('qrText').textContent=text;$('qrLink').hidden=!link;$('qrDel').hidden=!!link;$('qr').replaceChildren();$('qrDlg').showModal();
  try{const r=await(await zx()).writeBarcode(data,{format:'QRCode',scale:6,withQuietZones:true});if(!r.image)throw new Error(r.error);const im=new Image(),u=URL.createObjectURL(r.image);im.onload=()=>URL.revokeObjectURL(u);im.alt='QR code';im.src=u;$('qr').replaceChildren(im)}
  catch(e){console.warn(e);$('qr').textContent='The QR code could not be made.'}}
let giving=null;
function giveCard(c){const pack=note=>TAG+JSON.stringify([c.name,c.cat,est(c),c.expires,c.number,c.pin,c.url,note,c.color,c.code?.text||'',c.code?.format||'',c.fee,c.feeFrom,c.art]).replace(/[\u0080-\uffff]/g,x=>'\\u'+x.charCodeAt(0).toString(16).padStart(4,'0'));
  let d=pack(c.note);if(d.length>700)d=pack('');if(d.length>1100)return toast('This card holds too much data for one QR code.');giving=c.id;gaveAt=Date.now();
  showQr('Give '+c.name,'1. On the other phone, open this app and tap Add card, then Scan a friend\'s code.\n2. Point it at this code. It reads the code by itself.\n3. When that phone says "Card received", come back here to remove your copy.\n\nTreat this code like cash. It works only in this app, not at a store.',d,false)}
/* The phones never talk to each other, so the giver says when the card has arrived. Closing the code asks too, so a second copy is not left behind by accident. */
let gaveAt=0;const gaveAway=()=>{const c=get(giving);if(!c)return;ask1(`Did your friend get ${c.name}?`,'If their phone says "Card received" and they added it, remove your copy. Until then, keep it.',()=>{if(del(c)){giving=null;$('qrDlg').close();$('viewDlg').close();toast(`🎁 ${c.name} given away. Nice!`,()=>put(c))}},'Yes, remove mine','Not yet, keep it')};
$('qrDel').onclick=gaveAway;
$('qrDlg').addEventListener('close',()=>{if(giving&&get(giving)&&Date.now()-gaveAt>4000&&!document.hidden)gaveAway();else giving=null});
const appUrl=()=>location.host==='clique0j.github.io'?'https://giftcardwallet.github.io/':location.href.split(/[?#]/)[0];
$('share').onclick=()=>{giving=null;showQr('Share this app','Your friend points the iPhone camera at this code, opens the link in Safari, and adds the app to the Home Screen. They start with an empty wallet. Your cards are not shared.',appUrl(),true);};
$('qrLink').onclick=async()=>{if(navigator.share){try{await navigator.share({title:'Gift Card Wallet',url:appUrl()});return}catch(e){if(e.name==='AbortError')return}}toast(await copy(appUrl())?'Link copied.':'Copy the address from your browser to share it.')};

/* The first address is shared with other apps, so the wallet moved to its own. Old copies point there. */

if(OLD){$('moved').hidden=false;$('movedGo').href=HOME;$('movedBack').onclick=backup;$('movedCopy').onclick=async()=>toast(await copy(HOME)?'Address copied.':HOME)}
/* Install */
const alone=matchMedia('(display-mode:standalone)').matches||navigator.standalone,ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(/Mac/.test(navigator.userAgent)&&navigator.maxTouchPoints>1);
const no=()=>{try{return localStorage.getItem('giftwallet.noinstall')}catch{return 1}};let ask;
if(!OLD&&!alone&&!window.claude&&!no()&&ios){$('installText').textContent='Install this before you add cards. Tap the Share button (it may be under the ••• button), then Add to Home Screen. Then open the app from its icon. Safari can erase cards kept in a browser tab.';$('install').hidden=false}
addEventListener('beforeinstallprompt',e=>{e.preventDefault();ask=e;if(OLD||no())return;$('installText').textContent='Install the wallet to open it from its own icon, even with no signal.';$('installBtn').hidden=false;$('install').hidden=false});
$('installBtn').onclick=async()=>{ask?.prompt();await ask?.userChoice;$('install').hidden=true};
$('installNo').onclick=()=>{$('install').hidden=true;try{localStorage.setItem('giftwallet.noinstall','1')}catch{}};
if('serviceWorker'in navigator&&!window.claude&&/^https?:$/.test(location.protocol)){
  /* Use a new version as soon as it is ready, but never while someone is typing. */
  let had=!!navigator.serviceWorker.controller,fresh=false;const swap=()=>{if(fresh&&!document.querySelector('dialog[open]')){fresh=false;location.reload()}};
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(had){fresh=true;swap()}had=true});
  for(const d of document.querySelectorAll('dialog'))d.addEventListener('close',()=>setTimeout(swap,9000));
  navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).then(r=>document.addEventListener('visibilitychange',()=>{if(!document.hidden)r.update().catch(()=>{})})).catch(()=>{})}
if(window.claude)$('share').hidden=true;
if(stored().some(Boolean))lockScreen();else{cards=read();draw()}
if(rescued)toast(rescued==='prev'?'The saved data was damaged. Your wallet was recovered from its second copy.':'The saved data was damaged. Tap Menu, then Restore from a backup.');
}
