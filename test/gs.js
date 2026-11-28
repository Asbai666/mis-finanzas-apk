const fs=require('fs'); const E=require('../app/src/main/assets/engine.js');
// mock mínimo de Apps Script
const sheets={}; function mkSheet(n){ const data=[]; const sh={name:n,data,
 getRange(r,c,nr=1,nc=1){ return {setValues(v){v.forEach((row,i)=>row.forEach((x,j)=>{(data[r-1+i]=data[r-1+i]||[])[c-1+j]=x}));return this}, getValues(){const o=[];for(let i=0;i<nr;i++){o.push([]);for(let j=0;j<nc;j++)o[i].push(((data[r-1+i]||[])[c-1+j])??'')}return o}, clearContent(){for(let i=0;i<nr;i++)for(let j=0;j<nc;j++)if(data[r-1+i])data[r-1+i][c-1+j]='';return this}, setFontWeight(){return this},setBackground(){return this},setFontColor(){return this}}},
 getLastRow(){let l=0;data.forEach((r,i)=>{if(r&&r.some(x=>x!==''&&x!=null))l=i+1});return l}, getLastColumn(){return Math.max(0,...data.map(r=>r?r.length:0))}, setFrozenRows(){}, clearContents(){data.length=0}}; return sh;}
const ss={getName:()=>'Mis Finanzas APK',getSheetByName:n=>sheets[n]||null,insertSheet:n=>(sheets[n]=mkSheet(n))};
const events={}; let eid=0; const cal={getEventById:id=>events[id]||null,createEvent(t,a,b,o){const id='e'+(++eid);const ev={id,t,d:o.description,getId:()=>id,setTitle(x){this.t=x},setDescription(x){this.d=x},setTime(){},deleteEvent(){delete events[id]},removeAllReminders(){},addPopupReminder(){}};events[id]=ev;return ev}};
const props={};
global.SpreadsheetApp={getActiveSpreadsheet:()=>ss}; global.CalendarApp={getDefaultCalendar:()=>cal};
global.PropertiesService={getScriptProperties:()=>({getProperty:k=>props[k]||null,setProperty:(k,v)=>props[k]=v,deleteProperty:k=>delete props[k]})};
global.LockService={getScriptLock:()=>({waitLock(){},releaseLock(){}})};
global.ContentService={createTextOutput:t=>({t,setMimeType(){return this}}),MimeType:{JSON:1}};
global.Utilities={formatDate:(d)=>d.toISOString().slice(0,10),sleep(){}}; global.Session={getScriptTimeZone:()=>'America/Mexico_City'}; global.Logger={log:console.log};
eval(fs.readFileSync('../apps-script/Code.gs','utf8')+';global.doPost=doPost;');
const call=o=>JSON.parse(doPost({postData:{contents:JSON.stringify(o)}}).t);
const S=E.nuevoEstado('2026-11-27'); E.cuenta(S,'pension').monto=2500; S.ingresos.q1=9000; S.ingresos.q2=9500; S.listo=true; S.movs.push({id:'x',tipo:'gasto',fecha:'2026-11-27',monto:100,metodo:'efectivo',cat:'Otros'});
const P=E.plan(S,'2026-11-27');
console.log(call({action:'ping',token:'abcdefghijklmnop'}));
console.log(call({action:'ping',token:'otraclave12345'}).error.slice(0,40));
console.log(JSON.stringify(call({action:'push',token:'abcdefghijklmnop',state:S,eventos:E.eventos(S,P),hojas:{movimientos:[['2026-11-27','Gasto','','Otros','','Efectivo',100,'','']],plan:[],quincenas:[]}})));
console.log(Object.values(events).map(e=>e.t));
E.cuenta(S,'pension').monto=0; const P2=E.plan(S,'2026-11-27');
console.log(JSON.stringify(call({action:'push',token:'abcdefghijklmnop',state:S,eventos:E.eventos(S,P2),hojas:{}})), Object.keys(events).length);
const r=call({action:'pull',token:'abcdefghijklmnop'}); console.log('pull movs', r.state.movs.length, r.state.listo);
