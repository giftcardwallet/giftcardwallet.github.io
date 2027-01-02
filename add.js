'use strict';
{
/* Reads the alerts from the part of the address after #, which the browser never sends to a server. */
const $=i=>document.getElementById(i);let list=[];
try{const t=decodeURIComponent(escape(atob(location.hash.slice(1).replace(/-/g,'+').replace(/_/g,'/'))));list=JSON.parse(t).slice(0,150).filter(e=>/^[\w-]{1,60}$/.test(e[0])&&/^20\d{6}$/.test(e[1])&&typeof e[2]==='string').map(e=>({id:e[0],d:e[1],t:e[2].slice(0,120),m:!!e[3]}))}catch{}
const ie=s=>s.replace(/[\\;,]/g,'\\$&').replace(/[\r\n]+/g,' '),now=new Date().toISOString().replace(/[-:]|\.\d+/g,''),note='Open Gift Card Wallet from your Home Screen.';
const ics=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Gift card wallet//EN',...list.flatMap(e=>['BEGIN:VEVENT',`UID:${e.id}@giftwallet`,`DTSTAMP:${now}`,`DTSTART:${e.d}T090000`,`DTEND:${e.d}T091500`,...(e.m?['RRULE:FREQ=MONTHLY']:[]),`SUMMARY:${ie(e.t)}`,`DESCRIPTION:${note}`,'BEGIN:VALARM','ACTION:DISPLAY',`DESCRIPTION:${ie(e.t)}`,'TRIGGER:PT0S','END:VALARM','END:VEVENT']),'END:VCALENDAR',''].join('\r\n');
/* In the installed app this page replaces the wallet, so Back reopens it. In a separate Safari page that link would open an empty wallet, so it says what to do. */
const app=navigator.standalone||matchMedia('(display-mode:standalone)').matches;
if(!app){for(const i of['back','back2'])$(i).onclick=e=>{e.preventDefault();window.close();setTimeout(()=>{$('back').textContent='Close this page, then open the wallet from your Home Screen';$('done').hidden=true},300)}}
$('go').addEventListener('click',()=>setTimeout(()=>$('done').hidden=false,1200));
if(!list.length){$('go').hidden=true;$('how').textContent='There are no alerts here. Open Gift Card Wallet, tap Menu, then choose a reminder.'}
else{$('n').textContent=`${list.length} ${list.length===1?'alert':'alerts'}, at 9 am`;
  const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(/Mac/.test(navigator.userAgent)&&navigator.maxTouchPoints>1);
  if(ios)$('go').href='data:text/calendar;charset=utf-8,'+encodeURIComponent(ics);else{$('go').href=URL.createObjectURL(new Blob([ics],{type:'text/calendar'}));$('go').download='gift-card-alerts.ics';$('how').textContent='Tap Add to Calendar, then open the file.'}
  for(const e of list){const li=document.createElement('li'),b=document.createElement('strong'),d=document.createElement('div'),a=document.createElement('a');b.textContent=e.t;d.textContent=new Date(+e.d.slice(0,4),+e.d.slice(4,6)-1,+e.d.slice(6)).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',year:'numeric'})+(e.m?', then every month':'');
    a.textContent='Use Google Calendar instead';a.target='_blank';a.rel='noopener noreferrer';a.href='https://calendar.google.com/calendar/render?action=TEMPLATE&text='+encodeURIComponent(e.t)+`&dates=${e.d}T090000/${e.d}T091500&details=`+encodeURIComponent(note)+(e.m?'&recur='+encodeURIComponent('RRULE:FREQ=MONTHLY'):'');li.append(b,d,a);$('ev').append(li)}}
}
