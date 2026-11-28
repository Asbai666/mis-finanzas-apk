const {chromium}=require('playwright');(async()=>{const b=await chromium.launch(); const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:2}); const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
 p.on('dialog',d=>d.accept());
 const nx=async()=>{await p.click('.wz .btns .btn:last-child'); await p.waitForTimeout(150);};
 const err=async()=>p.evaluate(()=>{const e=document.querySelector('#wErr .err');return e?e.textContent:''});
 await p.goto('file:///home/claude/mis-finanzas-apk/app/src/main/assets/index.html'); await p.waitForTimeout(600);
 await nx(); console.log('sin quincenas:',await err());
 await p.fill('#w_q1','9000'); await p.fill('#w_q2','9500'); await p.fill('#w_pg','6000'); await nx();
 // Bancomer
 await nx(); console.log('sin saldo:',await err());
 await p.fill('#w_sc','5400'); await p.fill('#w_pni','3120.50'); await p.fill('#w_min','450'); await p.fill('#w_act','6100'); await p.fill('#w_msm','500'); await p.fill('#w_msn','4');
 await p.screenshot({path:'w_tc.png',fullPage:true}); await nx(); console.log('tras bancomer:',await err());
 // Oro: no debo nada
 await p.check('#w_vacia'); await p.waitForTimeout(150); await nx();
 // Free
 await p.fill('#w_sc','2000'); await p.fill('#w_pni','2000'); await p.fill('#w_min','300'); await p.fill('#w_ya','500'); await nx();
 // MP
 await p.fill('#w_sc','9000'); await p.fill('#w_pni','1428.34'); await p.fill('#w_min','200'); await nx(); console.log('mp:',await err());
 await p.fill('#w_pr_m','2313'); await p.fill('#w_pr_n','12'); await p.fill('#w_mo_s','77000'); await p.fill('#w_pe_m','2500'); await p.fill('#w_te_m','299'); await p.fill('#w_lu_m','100'); await nx();
 await p.click('.chips >> text=Netflix'); await p.fill('#wr_m','299'); await p.fill('#wr_d','5'); await p.selectOption('#wr_t','free'); await p.click('text=+ Agregar este cargo'); await p.waitForTimeout(150);
 await p.fill('#wr_n','Gimnasio'); await p.fill('#wr_m','599'); await p.fill('#wr_d','10'); await p.selectOption('#wr_t','debito'); await p.click('text=+ Agregar este cargo'); await p.waitForTimeout(150);
 await p.screenshot({path:'w_rec.png',fullPage:true}); await nx(); await nx(); await p.waitForTimeout(400);
 await p.screenshot({path:'home.png',fullPage:true});
 // pago parcial
 await p.evaluate(()=>App.go('pagos')); await p.waitForTimeout(200); await p.screenshot({path:'pagos.png',fullPage:true});
 await p.locator('#v-pagos .it').first().click(); await p.waitForTimeout(300); await p.click('#pgModo >> text=Pago parcial'); await p.waitForTimeout(100); await p.fill('#pgM','1000'); await p.screenshot({path:'parcial.png'}); await p.click('text=Registrar pago parcial'); await p.waitForTimeout(300);
 console.log('toast',await p.$eval('#toast',x=>x.textContent));
 await p.evaluate(()=>App.go('tarjetas')); await p.waitForTimeout(200); await p.screenshot({path:'tarj.png',fullPage:true});
 await p.evaluate(()=>App.sub('tarjeta','bancomer')); await p.waitForTimeout(200); await p.screenshot({path:'det.png',fullPage:true});
 for (const s of ['movs','revision','ahorro','recurrentes','cuentas','cuentasT','ingresos','avisos','google','reset']) { await p.evaluate(s=>App.sub(s),s); await p.waitForTimeout(80); }
 await p.evaluate(()=>App.go('mas')); await p.waitForTimeout(100); await p.screenshot({path:'mas.png',fullPage:true});
 const r=await p.evaluate(()=>{const S=App.S,P=App.P; return JSON.stringify({tc:E.tarjetas(S).map(c=>{const t=E.tarjeta(S,c.id,E.todayISO(),P);return c.id+' saldo '+t.saldo+' prox '+(t.proxPago?t.proxPago.falta+'@'+t.proxPago.vence:'-')}), rec:P.obligaciones.filter(o=>o.auto).slice(0,2).map(o=>o.nombre+o.vence+o.estado), bancomerNext:E.estados(S,E.cuenta(S,'bancomer')).slice(0,4).map(e=>e.corte+':'+e.monto)})});
 console.log(r);
 console.log('ERRS',JSON.stringify(errs)); await b.close();})();
