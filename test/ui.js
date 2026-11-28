const {chromium}=require('playwright');(async()=>{const b=await chromium.launch(); const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:2}); const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
 p.on('dialog',d=>d.accept());
 await p.goto('file:///home/claude/mf-apk/app/src/main/assets/index.html'); await p.waitForTimeout(600);
 await p.screenshot({path:'w1.png'});
 await p.fill('#w_q1','9000'); await p.fill('#w_q2','9500'); await p.fill('#w_pg','6000'); await p.click('text=Siguiente'); await p.waitForTimeout(200);
 await p.fill('#w_bancomer_p','3120.50'); await p.fill('#w_bancomer_s','5400'); await p.fill('#w_mp_p','1428.34'); await p.screenshot({path:'w2.png',fullPage:true});
 await p.click('text=Siguiente'); await p.waitForTimeout(200);
 await p.fill('#w_pr_m','2313'); await p.fill('#w_pr_n','12'); await p.fill('#w_mo_s','77000'); await p.fill('#w_pe_m','2500'); await p.fill('#w_te_m','299'); await p.fill('#w_lu_m','100');
 await p.click('text=Siguiente'); await p.waitForTimeout(200); await p.click('text=Empezar'); await p.waitForTimeout(400);
 await p.screenshot({path:'home.png',fullPage:true});
 // gasto con tarjeta a MSI
 await p.click('#nav [data-add]'); await p.waitForTimeout(400); await p.fill('#mvMonto','6000'); await p.click('text=💳 Santander Free'); await p.click('text=A meses sin intereses'); await p.click('.chips >> text=Hogar'); await p.screenshot({path:'gasto.png'}); await p.click('#mvBody >> text=Guardar'); await p.waitForTimeout(300);
 // gasto efectivo
 await p.click('text=Anotar gasto'); await p.waitForTimeout(300); await p.fill('#mvMonto','150'); await p.click('.chips >> text=Alimentación'); await p.click('#mvBody >> text=Guardar'); await p.waitForTimeout(300);
 // pagar primer pago
 const firstPay=p.locator('.todo button:has-text("Pagar")').first(); await firstPay.click(); await p.waitForTimeout(300); await p.screenshot({path:'pagar.png'}); await p.click('text=Marcar como pagado'); await p.waitForTimeout(300);
 await p.screenshot({path:'home2.png',fullPage:true});
 await p.click('#nav [data-v=plan]'); await p.waitForTimeout(200); await p.screenshot({path:'plan.png',fullPage:true});
 await p.click('#nav [data-v=tarjetas]'); await p.waitForTimeout(200); await p.screenshot({path:'tarj.png',fullPage:true});
 await p.click('.tc:nth-of-type(2) >> text=Capturar corte'); await p.waitForTimeout(300); await p.fill('#ctP','1795'); await p.screenshot({path:'corte.png'}); await p.click('text=Guardar corte'); await p.waitForTimeout(300);
 await p.click('.tc:nth-of-type(3) >> text=Detalle'); await p.waitForTimeout(200); await p.screenshot({path:'det.png',fullPage:true});
 for (const s of ['movs','revision','ahorro','cuentas','ingresos','avisos','google','reset']) { await p.evaluate(s=>App.sub(s),s); await p.waitForTimeout(120); if(s==='revision'||s==='cuentas') await p.screenshot({path:'s_'+s+'.png',fullPage:true}); }
 console.log(await p.evaluate(()=>JSON.stringify({movs:App.S.movs.length,cortes:App.S.cortes.length,libre:App.P.actual.libre, q:App.P.actual.nombre})));
 console.log('ERRS',JSON.stringify(errs)); await b.close();})();
