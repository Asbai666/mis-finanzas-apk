/* Mis Finanzas · interfaz. Guarda todo en el teléfono y lo respalda en tu Google Sheet. */
const App = (() => {
  'use strict';
  const A = window.Android || null;
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const M = n => E.money(n), M2 = n => E.money2(n);
  const num = v => { const n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : 0; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const hoy = () => E.todayISO();
  let S, P, VIEW = 'inicio', SUB = null, SUBARG = null;

  /* ---------- puente con Android ---------- */
  const cbs = {}; let cbn = 1;
  window.__cb = (id, s) => { const f = cbs[id]; delete cbs[id]; if (f) f(typeof s === 'string' ? JSON.parse(s) : s); };
  function nat(method, ...args) {
    return new Promise((ok, no) => {
      if (!A || !A[method]) return no(new Error('Solo disponible en la app de Android'));
      const id = cbn++; cbs[id] = r => r && r.ok === false ? no(Object.assign(new Error(r.error || 'Error'), r)) : ok(r);
      A[method](id, ...args);
    });
  }
  window.onNative = (type, s) => {
    const d = s ? JSON.parse(s) : {};
    if (type === 'resume') { recalc(); render(); pushAlarms(); if (dirty()) syncSoon(800); }
    if (type === 'open') openFrom(d.kind);
  };
  window.onBack = () => {
    if ($('#sheet').classList.contains('on')) { closeSheet(); return true; }
    if (SUB && S.listo) { back(); return true; }
    if (VIEW !== 'inicio' && S.listo) { go('inicio'); return true; }
    return false;
  };
  function openFrom(kind) {
    if (kind === 'gastos') { go('inicio'); sheetMov({ tipo: 'gasto' }); }
    else if (kind === 'revision') sub('revision');
    else if (kind === 'corte') go('tarjetas');
    else go('inicio');
  }

  /* ---------- estado ---------- */
  function load() {
    let j = null; try { j = A ? A.load() : localStorage.getItem('mf_state'); } catch (e) { }
    try { S = j ? JSON.parse(j) : null; } catch (e) { S = null; }
    if (!S || !S.v) S = E.nuevoEstado();
    S.marcas = S.marcas || { sinGastos: '', revision: '' }; S.google = S.google || { url: '', token: '' };
    S.recurrentes = S.recurrentes || []; S.cortes = S.cortes || []; S.apartados = S.apartados || [];
  }
  function persist() { const j = JSON.stringify(S); try { if (A) A.save(j); else localStorage.setItem('mf_state', j); } catch (e) { toast('No se pudo guardar: ' + e.message); } }
  function recalc() { P = E.plan(S, hoy()); }
  function save(msg) { S.editado = Date.now(); persist(); recalc(); render(); pushAlarms(); syncSoon(); if (msg) toast(msg); }
  function pushAlarms() {
    if (!A || !A.setAlarms) return;
    const ok = [E.add(hoy(), -1), hoy()].filter(f => S.movs.some(x => x.tipo === 'gasto' && x.fecha === f) || S.marcas.sinGastos === f);
    try { A.setAlarms(JSON.stringify({ avisos: E.avisos(S, P), ok })); } catch (e) { }
  }

  /* ---------- respaldo en Google (Apps Script) ---------- */
  let syncT = null, syncing = false, syncErr = '';
  const dirty = () => S.google.url && (S.sincronizado || 0) < (S.editado || 0);
  function syncSoon(ms) { if (!S.google.url || !A) return syncUi(); clearTimeout(syncT); syncT = setTimeout(push, ms || 2500); syncUi(); }
  function payload() {
    const pag = E.pagadoPor(S), qn = k => (P.qs.find(q => q.key === k) || {}).nombre || '';
    const cta = id => (E.cuenta(S, id) || {}).nombre || ({ efectivo: 'Efectivo', debito: 'Débito / transferencia' }[id] || id || '');
    return {
      state: S, eventos: E.eventos(S, P),
      hojas: {
        movimientos: S.movs.slice().sort((a, b) => a.fecha < b.fecha ? 1 : -1).map(x => [x.fecha, tipoN(x), x.concepto || '', x.cat || '', x.sub || '', cta(x.metodo || x.cuenta), x.monto, +x.msi > 1 ? x.msi : '', x.quincena ? qn(x.quincena) : '']),
        plan: P.obligaciones.filter(o => o.vence <= E.add(hoy(), 200)).map(o => [o.pagarEl, qn(o.q), o.nombre, o.monto, o.vence, o.corte || '', o.estado, pag[o.clave] || 0, o.estimado ? 'estimado' : '']),
        quincenas: P.quincenas.slice(0, 12).map(q => [q.nombre, q.fecha, q.ingreso, q.ingresoReal > 0 ? 'real' : 'estimado', q.totPagos, q.gastos, q.ahorro, q.libre])
      }
    };
  }
  async function push() {
    if (syncing || !S.google.url) return; syncing = true; syncUi();
    const marca = S.editado || 0;
    try {
      await nat('sync', 'push', JSON.stringify(Object.assign({ url: S.google.url, token: S.google.token }, payload())));
      S.sincronizado = Math.max(S.sincronizado || 0, marca); S.google.ultimo = new Date().toISOString(); syncErr = ''; persist();
    } catch (e) { syncErr = e.message || String(e); }
    syncing = false; syncUi();
    if (dirty() && !syncErr) syncSoon(1500);
  }
  function syncUi() {
    const b = $('#sync'); if (!b) return; const t = b.querySelector('span');
    b.className = 'sync';
    if (!S.google.url) { t.textContent = 'Sin respaldo'; return; }
    if (syncing) { b.classList.add('pend'); t.textContent = 'Guardando…'; return; }
    if (syncErr) { b.classList.add('err'); t.textContent = 'Sin respaldo'; return; }
    if (dirty()) { b.classList.add('pend'); t.textContent = 'Pendiente'; return; }
    b.classList.add('ok'); t.textContent = 'Respaldado';
  }
  function syncTap() { if (!S.google.url) return sub('google'); if (syncErr) { toast(syncErr); } push(); }

  /* ---------- navegación ---------- */
  function go(v) { VIEW = v; SUB = null; render(); window.scrollTo(0, 0); }
  function sub(s, arg) { SUB = s; SUBARG = arg; render(); window.scrollTo(0, 0); }
  function back() { SUB = null; render(); }
  function render() {
    document.querySelectorAll('section.view').forEach(x => x.classList.remove('on'));
    $('#nav').style.display = S.listo ? '' : 'none';
    const nombre = (S.perfil.nombre || '').split(' ')[0];
    $('#saludo').firstChild.nodeValue = S.listo ? saludo() + (nombre ? ', ' + nombre : '') : 'Mis Finanzas';
    $('#subsal').textContent = S.listo ? E.labelL(hoy()).replace(/^\w+/, d => ({ Dom: 'Domingo', Lun: 'Lunes', Mar: 'Martes', 'Mié': 'Miércoles', Jue: 'Jueves', Vie: 'Viernes', 'Sáb': 'Sábado' }[d] || d)) : 'Empieza en ceros';
    if (!S.listo) { $('#v-sub').classList.add('on'); $('#v-sub').innerHTML = wizard(); syncUi(); return; }
    document.querySelectorAll('#nav [data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === VIEW && !SUB));
    if (SUB) { $('#v-sub').classList.add('on'); $('#v-sub').innerHTML = (SUBS[SUB] || (() => ''))(SUBARG); }
    else { const el = $('#v-' + VIEW); el.classList.add('on'); el.innerHTML = VIEWS[VIEW](); }
    syncUi();
  }
  function saludo() { const h = new Date().getHours(); return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'; }
  const backBar = (t, lead) => `<div style="display:flex;align-items:center;gap:8px;margin:2px 0 12px"><button class="btn ghost sm" onclick="App.back()">‹ Atrás</button><h2 style="font-size:19px;font-weight:800">${esc(t)}</h2></div>${lead ? `<p class="mute sm" style="margin:-6px 0 12px">${lead}</p>` : ''}`;

  /* ================= INICIO ================= */
  function sobre(q) {
    if (!q) return '';
    const ing = q.ingreso + q.extras, tot = Math.max(ing, q.totPagos + q.gastos + Math.max(0, q.ahorro), 1);
    const w = v => Math.max(0, v) / tot * 100;
    const lib = Math.max(0, q.libre);
    return `<div class="sobre">
      <div class="q">${esc(q.nombre)} · ${E.label(q.fecha)} al ${E.label(q.fin)}</div>
      <div class="libre num ${q.libre < 0 ? 'neg' : ''}">${M(q.libre)}</div>
      <div class="lbl">${q.libre < 0 ? 'te faltan para cubrir esta quincena' : 'te queda libre esta quincena'}${q.actual && q.libre > 0 ? ` · ${M(q.porDia)} por día (${q.diasRest} ${q.diasRest === 1 ? 'día' : 'días'})` : ''}</div>
      <div class="barra"><b class="c-pag" style="width:${w(q.totPagos)}%"></b><b class="c-gas" style="width:${w(q.gastos)}%"></b><b class="c-aho" style="width:${w(q.ahorro)}%"></b><b class="c-lib" style="width:${w(lib)}%"></b></div>
      <div class="ley">
        <span><i class="c-lib"></i>Ingreso${q.ingresoReal > 0 ? '' : ' (estimado)'}<em class="num">${M(ing)}</em></span>
        <span><i class="c-pag"></i>Pagos<em class="num">${M(q.totPagos)}</em></span>
        <span><i class="c-gas"></i>Gastado<em class="num">${M(q.gastos)}</em></span>
        <span><i class="c-aho"></i>Ahorro<em class="num">${M(q.ahorro)}</em></span>
      </div>
      <div class="acc"><button class="main" onclick="App.sheetMov({tipo:'gasto'})">Anotar gasto</button><button onclick="App.go('plan')">Ver reparto</button></div>
    </div>`;
  }
  function todoItem(t) {
    const o = t.o;
    switch (t.k) {
      case 'vencido': return td('r', '⚠️', `Venció ${o.nombre}`, `${M2(o.falta)} · venció el ${E.label(o.vence)}. Págalo hoy para no generar más cargos.`, `<button class="btn sm" onclick="App.sheetPagar('${o.clave}')">Pagar</button>`);
      case 'corte': return td('w', '📄', `Captura el corte de ${t.c.nombre}`, `cortó el ${E.label(t.e.corte)} · vence el ${E.label(t.e.limite)}${t.e.calc > 0 ? ' · en la app llevas ' + M(t.e.calc) : ''}`, `<button class="btn sm" onclick="App.sheetCorte('${t.c.id}')">Capturar</button>`);
      case 'deposito': return td('g', '💵', `Registra tu depósito`, `de tu ${t.q.nombre}; mientras, uso el estimado de ${M(t.q.ingresoEst)}`, `<button class="btn sm" onclick="App.sheetMov({tipo:'ingreso',quincena:'${t.q.key}'})">Registrar</button>`);
      case 'gastos': return td('', '📝', '¿Ya anotaste tus gastos de hoy?', 'Hoy no tienes ningún gasto. Tarjetas, transferencias y efectivo cuentan.', `<button class="btn sm" onclick="App.sheetMov({tipo:'gasto'})">Gasto</button><button class="btn ghost sm" onclick="App.sinGastos()">No gasté</button>`);
      case 'revision': return td('', '🗓️', 'Haz tu revisión semanal', t.rv.ultima ? `la última fue hace ${t.rv.hace} días` : '10 minutos para encontrar lo que no anotaste', `<button class="btn sm" onclick="App.sub('revision')">Revisar</button>`);
      case 'pago': return td('', '💸', `Paga ${o.nombre} ${M(o.falta)}`, `toca pagarlo con esta quincena · vence el ${E.label(o.vence)}${o.estimado ? ' · estimado' : ''}${o.estado === 'parcial' ? ' · llevas ' + M(o.pagado) : ''}`, `<button class="btn sm" onclick="App.sheetPagar('${o.clave}')">Pagar</button>`);
    }
    return '';
  }
  const td = (c, ic, t, s, b) => `<div class="todo ${c}"><div class="ic">${ic}</div><div class="tx"><b>${esc(t)}</b><span>${esc(s)}</span></div><div class="bt">${b}</div></div>`;
  function vInicio() {
    const q = P.actual, T = E.pendientes(S, P);
    const prox = P.obligaciones.filter(o => o.estado !== 'pagado' && o.q !== (q && q.key)).slice(0, 4);
    return sobre(q) +
      `<div class="card"><h2>Qué hacer ahora</h2>${T.length ? T.map(todoItem).join('') : '<div class="empty">Todo al día. No tienes pendientes.</div>'}</div>` +
      (prox.length ? `<div class="card"><h2>Lo que sigue<span class="r">siguiente quincena</span></h2>${prox.map(obRow).join('')}</div>` : '');
  }
  function obRow(o) {
    const c = E.cuenta(S, o.cuenta) || {};
    const st = o.estado === 'pagado' ? '<span class="tag g">Pagado</span>' : o.vencido ? '<span class="tag r">Vencido</span>' : o.estado === 'parcial' ? '<span class="tag w">Parcial</span>' : o.estimado ? '<span class="tag">Estimado</span>' : '';
    return `<div class="row" onclick="App.sheetPagar('${o.clave}')"><span class="dot" style="background:${c.color || '#7C8C84'}"></span><div class="tx"><b>${esc(o.nombre)}</b><span>vence ${E.label(o.vence)}${o.corte ? ' · cortó ' + E.label(o.corte) : ''}${o.adelantado && o.estado !== 'pagado' ? ' · adelantado para equilibrar' : ''} ${st}</span></div><div class="amt num">${M(o.estado === 'pagado' ? o.pagado : o.falta)}${o.estado === 'parcial' ? `<small>de ${M(o.monto)}</small>` : ''}</div></div>`;
  }

  /* ================= QUINCENAS ================= */
  let abiertas = {};
  function vPlan() {
    const Q = P.quincenas.slice(0, 8);
    return `<h2 style="font-size:22px;font-weight:800;margin:4px 2px 4px">Reparto por quincena</h2><p class="mute sm" style="margin:0 2px 12px">Cada pago va en la última quincena que llega antes de que venza${' '}(y, en tarjetas, después del corte). Toca el ingreso para cambiar lo que esperas recibir.</p>` +
      Q.map((q, i) => {
        const open = abiertas[q.key] != null ? abiertas[q.key] : i < 2;
        return `<div class="card"><div class="qhd" onclick="App.toggleQ('${q.key}')"><h3>${esc(q.nombre)}${q.actual ? ' <span class="tag g">actual</span>' : ''}</h3><span class="mute sm">${E.label(q.fecha)}</span><span class="chev">${open ? '▾' : '▸'}</span></div>
          <div class="qsum"><div onclick="App.sheetIngresoQ('${q.key}')"><span>Ingreso${q.ingresoReal > 0 ? '' : ' est.'} ✎</span><b class="num">${M(q.ingreso + q.extras)}</b></div><div><span>Pagos</span><b class="num">${M(q.totPagos)}</b></div><div><span>Libre</span><b class="num ${q.libre < 0 ? 'neg' : 'pos'}">${M(q.libre)}</b></div></div>
          ${q.libre < 0 ? `<div class="hint neg">No alcanza: faltan ${M(-q.libre)}. Revisa si puedes adelantar parte de un pago a la quincena anterior o bajar el abono a la moto.</div>` : ''}
          ${open ? (q.pagos.length ? q.pagos.map(obRow).join('') : '<div class="empty">Sin pagos en esta quincena.</div>') + (q.gastos || q.ahorro ? `<div class="row"><span class="dot" style="background:var(--amber)"></span><div class="tx"><b>Gastos y ahorro</b><span>lo que ya registraste en esta quincena</span></div><div class="amt num">${M(q.gastos + q.ahorro)}</div></div>` : '') : ''}
        </div>`;
      }).join('');
  }
  function toggleQ(k) { const i = P.quincenas.findIndex(q => q.key === k); const cur = abiertas[k] != null ? abiertas[k] : i < 2; abiertas[k] = !cur; render(); }

  /* ================= TARJETAS ================= */
  function vTarjetas() {
    const T = E.tarjetas(S).map(c => E.tarjeta(S, c.id, hoy(), P));
    const tot = E.sum(T, t => t.saldo), lim = E.sum(T, t => t.c.limite || 0);
    return `<h2 style="font-size:22px;font-weight:800;margin:4px 2px 2px">Tarjetas de crédito</h2><p class="mute sm" style="margin:0 2px 12px">Debes ${M(tot)} de ${M(lim)} (${lim ? Math.round(tot / lim * 100) : 0}% de uso). Captura cada corte para que el plan use el monto exacto del banco.</p>` +
      T.map(t => {
        const pp = t.proxPago, c = t.c;
        return `<div class="tc" style="--c:${c.color}"><div class="hd"><h3>${esc(c.nombre)}</h3><b class="num">${M(t.saldo)}</b></div>
          <div class="uso"><b style="width:${Math.min(100, t.uso)}%"></b></div><div class="xs mute">${t.uso}% de ${M(c.limite)} · disponible ${M(t.disponible)} · corta el ${c.corte}, paga el ${c.pago}</div>
          <div class="kv"><div><span>Próximo pago${pp && pp.estimado ? ' (estimado)' : ''}</span><b class="num">${pp ? M(pp.falta) : '—'}</b><div class="xs mute">${pp ? 'vence ' + E.label(pp.vence) + ' · pagar el ' + E.label(pp.pagarEl) : 'sin pagos pendientes'}</div></div>
          <div><span>Próximo corte</span><b>${t.prox ? E.label(t.prox.corte) : '—'}</b><div class="xs mute">${t.prox ? 'llevas ' + M(t.prox.calc) + ' en este periodo' : ''}</div></div></div>
          ${t.porCapturar.length ? `<div class="hint" style="color:var(--amber);font-weight:700">Falta capturar el corte del ${E.label(t.porCapturar[0].corte)}</div>` : ''}
          <div class="btns"><button class="btn sm" onclick="App.sheetCorte('${c.id}')">Capturar corte</button>${pp ? `<button class="btn ghost sm" onclick="App.sheetPagar('${pp.clave}')">Pagar</button>` : ''}<button class="btn ghost sm" onclick="App.sheetMov({tipo:'gasto',metodo:'${c.id}'})">Compra</button><button class="btn ghost sm" onclick="App.sub('tarjeta','${c.id}')">Detalle</button></div></div>`;
      }).join('');
  }
  function sTarjeta(id) {
    const t = E.tarjeta(S, id, hoy(), P), c = t.c;
    const est = t.estados.filter(e => e.limite >= E.add(hoy(), -70) && (e.corte <= (t.prox ? t.prox.corte : hoy()) || e.monto > 0)).slice(0, 8);
    return backBar(c.nombre, `Corta el día ${c.corte} y se paga el día ${c.pago}. Límite ${M(c.limite)}.`) +
      `<div class="card"><h2>Estados de cuenta</h2><p class="lead">Monto para no generar intereses de cada corte. Toca uno para capturarlo o corregirlo.</p>${est.map(e => {
        const st = e.ob && e.ob.estado === 'pagado' ? '<span class="tag g">Pagado</span>' : e.cap ? '<span class="tag g">Capturado</span>' : e.corte < hoy() ? '<span class="tag w">Por capturar</span>' : t.prox && e.corte === t.prox.corte ? '<span class="tag">En curso</span>' : '<span class="tag">Próximo</span>';
        return `<div class="row" onclick="App.sheetCorte('${id}','${e.corte}')"><div class="tx"><b>Corte ${E.label(e.corte)} → vence ${E.label(e.limite)}</b><span>${st}${e.cap && +e.cap.minimo ? ' · mínimo ' + M(e.cap.minimo) : ''}${e.cap ? '' : ' · compras ' + M(e.calc)}</span></div><div class="amt num">${M(e.monto)}${e.pagado ? `<small>pagado ${M(e.pagado)}</small>` : ''}</div></div>`;
      }).join('') || '<div class="empty">Sin cortes todavía.</div>'}</div>` +
      `<div class="card"><h2>Compras de este periodo<span class="r">${t.prox ? 'corta ' + E.label(t.prox.corte) : ''}</span></h2>${t.periodo.length ? t.periodo.map(movRow).join('') : '<div class="empty">Sin compras desde el último corte.</div>'}</div>` +
      `<div class="card"><h2>Meses sin intereses</h2>${t.msi.length ? t.msi.map(m => `<div class="row" onclick="App.sheetMov({id:'${m.mov.id}'})"><div class="tx"><b>${esc(m.mov.concepto || m.mov.cat || 'Compra')}</b><span>${m.n} meses de ${M2(m.mensual)} · faltan ${m.faltan}</span></div><div class="amt num">${M(m.resta)}<small>por pagar</small></div></div>`).join('') : '<div class="empty">No tienes compras a meses.</div>'}</div>` +
      `<div class="card"><h2>Cargos recurrentes</h2>${S.recurrentes.filter(r => r.cuenta === id).map(r => `<div class="row" onclick="App.sheetRec('${r.id}')"><div class="tx"><b>${esc(r.nombre)}</b><span>${+r.cada === 12 ? 'anual, ' + E.MESL[(+r.mes || 1) - 1] : 'cada mes'} el día ${r.dia}${r.activo === false ? ' · pausado' : ''}</span></div><div class="amt num">${M(r.monto)}</div></div>`).join('') || '<div class="empty">Ninguno.</div>'}<div class="btns"><button class="btn ghost sm" onclick="App.sheetRec(null,'${id}')">+ Cargo recurrente</button><button class="btn ghost sm" onclick="App.sheetCuenta('${id}')">Editar tarjeta</button></div></div>`;
  }

  /* ================= MÁS ================= */
  function vMas() {
    const it = (ic, t, s, on) => `<div class="row" onclick="${on}"><div class="ic">${ic}</div><div class="tx"><b>${t}</b><span>${s}</span></div><span class="chev">›</span></div>`;
    const rv = E.revision(S, hoy());
    return `<div class="card menu"><h2>Registros</h2>
      ${it('🧾', 'Movimientos', S.movs.length + ' registrados · editar o borrar', "App.sub('movs')")}
      ${it('🗓️', 'Revisión semanal', rv.vacios + ' días sin gastos en las últimas 2 semanas', "App.sub('revision')")}
      ${it('🐷', 'Ahorro', 'apartar, retirar y tus apartados', "App.sub('ahorro')")}</div>
      <div class="card menu"><h2>Configuración</h2>
      ${it('🏦', 'Cuentas y deudas', 'préstamo, moto, pensión, servicios, tarjetas', "App.sub('cuentas')")}
      ${it('💵', 'Quincenas y presupuesto', 'lo que ganas y lo que planeas gastar', "App.sub('ingresos')")}
      ${it('🔔', 'Avisos del teléfono', 'gastos ' + S.ajustes.horaGastos + ':00 · pagos ' + S.ajustes.horaPagos + ':00', "App.sub('avisos')")}
      ${it('☁️', 'Respaldo en Google', S.google.url ? 'conectado · Calendar y Google Sheets' : 'sin conectar', "App.sub('google')")}
      ${it('↺', 'Empezar de cero', 'borra todo lo registrado en el teléfono', "App.sub('reset')")}</div>
      <p class="xs mute" style="text-align:center">Mis Finanzas · Asbai Jiménez (AJM)</p>`;
  }
  const tipoN = x => ({ gasto: 'Gasto', ingreso: x.quincena ? 'Quincena' : 'Ingreso extra', pago: x.clave ? 'Pago' : 'Abono', ahorro: 'Ahorro', retiro: 'Retiro de ahorro' }[x.tipo] || x.tipo);
  function metN(id) { if (!id) return ''; const c = E.cuenta(S, id); return c ? c.nombre : id === 'efectivo' ? 'Efectivo' : id === 'debito' ? 'Débito' : id; }
  function movRow(x) {
    const sign = x.tipo === 'ingreso' || x.tipo === 'retiro' ? '+' : '';
    const det = [tipoN(x), x.cat && x.tipo === 'gasto' ? x.cat + (x.sub ? ' · ' + x.sub : '') : '', metN(x.metodo || x.cuenta), +x.msi > 1 ? x.msi + ' MSI' : ''].filter(Boolean).join(' · ');
    return `<div class="row" onclick="App.sheetMov({id:'${x.id}'})"><div class="tx"><b>${esc(x.concepto || (x.tipo === 'gasto' ? x.sub || x.cat : tipoN(x)) || 'Movimiento')}</b><span>${esc(det)}</span></div><div class="amt num ${sign ? 'pos' : ''}">${sign}${M2(x.monto)}</div></div>`;
  }
  const SUBS = {
    tarjeta: sTarjeta,
    movs() {
      const L = S.movs.slice().sort((a, b) => a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : (b.creado || 0) - (a.creado || 0));
      const g = {}; L.forEach(x => (g[x.fecha] = g[x.fecha] || []).push(x));
      return backBar('Movimientos', 'Toca uno para editarlo o borrarlo. Si marcaste un pago por error, bórralo y vuelve a quedar pendiente.') +
        (Object.keys(g).map(f => `<div class="card"><h2>${E.labelL(f)}<span class="r">${M(E.sum(g[f].filter(x => x.tipo === 'gasto'), x => x.monto))} en gastos</span></h2>${g[f].map(movRow).join('')}</div>`).join('') || '<div class="card empty">Aún no registras nada.</div>');
    },
    revision() {
      const r = E.revision(S, hoy());
      return backBar('Revisión semanal', '10 minutos para que no se te escape ningún gasto.') +
        `<div class="card"><ol style="margin:0;padding-left:20px;font-size:14px;line-height:1.6"><li>Abre la app de <b>cada tarjeta</b> y revisa las compras de la semana.</li><li>Revisa tu <b>débito</b>: transferencias y retiros.</li><li>Los días en <b>amarillo</b> no tienen gastos: agrega lo que falte (la fecha se pone sola).</li><li>Si alguna tarjeta ya cortó, <b>captura el corte</b>.</li><li>Toca <b>Terminé mi revisión</b>.</li></ol>
        <div class="kv"><div><span>Días sin gastos</span><b>${r.vacios}</b></div><div><span>Gastado en ${r.dias.length} días</span><b class="num">${M(r.total)}</b></div></div></div>` +
        `<div class="card">${r.dias.map(d => { const vac = !d.gastos && !d.sinGastos; return `<div class="dia ${vac ? 'vac' : ''}"><div class="h"><div class="tx"><b>${E.labelL(d.fecha)}${d.hoy ? ' · hoy' : ''}</b><span class="xs mute">${d.gastos ? d.gastos + (d.gastos === 1 ? ' gasto · ' : ' gastos · ') + M(d.total) : d.sinGastos ? 'marcaste que no gastaste' : 'sin gastos'}</span></div><button class="btn sm" onclick="App.sheetMov({tipo:'gasto',fecha:'${d.fecha}'})">+ Gasto</button>${d.hoy && vac ? '<button class="btn ghost sm" onclick="App.sinGastos()">No gasté</button>' : ''}</div>${d.items.map(x => `<div class="it" onclick="App.sheetMov({id:'${x.id}'})"><span>${esc(x.concepto || x.sub || x.cat || tipoN(x))} <span class="mute">· ${esc(metN(x.metodo || x.cuenta))}</span></span><b class="num">${M2(x.monto)}</b></div>`).join('')}</div>`; }).join('') || '<div class="empty">Aún no hay días para revisar.</div>'}
        <button class="btn block" style="margin-top:6px" onclick="App.revisionHecha()">Terminé mi revisión</button></div>`;
    },
    ahorro() {
      const sal = {}; S.movs.filter(x => x.tipo === 'ahorro' || x.tipo === 'retiro').forEach(x => { sal[x.cuenta || 'Ahorro'] = (sal[x.cuenta || 'Ahorro'] || 0) + (x.tipo === 'ahorro' ? x.monto : -x.monto); });
      const tot = Object.values(sal).reduce((a, b) => a + b, 0);
      return backBar('Ahorro', 'Al apartar, el dinero sale de tu quincena; al retirar, regresa.') +
        `<div class="card"><h2>Tu ahorro<span class="r num">${M(tot)}</span></h2>${S.apartados.map((a, i) => { const s = sal[a.nombre] || 0; return `<div class="row"><div class="tx"><b>${esc(a.nombre)}</b><span>${a.meta ? Math.round(s / a.meta * 100) + '% de ' + M(a.meta) : 'sin meta'}</span></div><div class="amt num">${M(s)}</div><button class="btn ghost sm" onclick="App.delApartado(${i})">✕</button></div>`; }).join('')}
        <div class="btns"><button class="btn sm" onclick="App.sheetMov({tipo:'ahorro'})">Apartar</button><button class="btn ghost sm" onclick="App.sheetMov({tipo:'retiro'})">Retirar</button><button class="btn ghost sm" onclick="App.sheetApartado()">+ Apartado</button></div></div>`;
    },
    cuentas() {
      const L = S.cuentas.filter(c => c.tipo !== 'tarjeta'), T = E.tarjetas(S);
      const desc = c => c.tipo === 'meta' ? (+c.saldo ? `debes ${M(c.saldo)} · liquidar en ${mesL(c.hasta)}` : 'sin saldo') : (+c.monto ? `${M(c.monto)} ${+c.cada === 2 ? 'cada 2 meses' : 'al mes'} · día ${c.dia}${+c.pagos ? ' · ' + c.pagos + ' pagos desde ' + mesL(c.desde) : ' · desde ' + mesL(c.desde)}` : 'en ceros: no genera pagos');
      return backBar('Cuentas y deudas', 'Lo que pagas cada mes. Una cuenta en $0 no genera pagos.') +
        `<div class="card"><h2>Pagos y deudas</h2>${L.map(c => `<div class="row" onclick="App.sheetCuenta('${c.id}')"><div class="tx"><b>${esc(c.nombre)}</b><span>${esc(desc(c))}</span></div><span class="chev">›</span></div>`).join('')}<div class="btns"><button class="btn ghost sm" onclick="App.sheetCuenta(null,'fijo')">+ Pago fijo</button><button class="btn ghost sm" onclick="App.sheetCuenta(null,'meta')">+ Deuda con fecha meta</button></div></div>` +
        `<div class="card"><h2>Tarjetas</h2>${T.map(c => `<div class="row" onclick="App.sheetCuenta('${c.id}')"><span class="dot" style="background:${c.color}"></span><div class="tx"><b>${esc(c.nombre)}</b><span>corte ${c.corte} · pago ${c.pago} · límite ${M(c.limite)}</span></div><span class="chev">›</span></div>`).join('')}<div class="btns"><button class="btn ghost sm" onclick="App.sheetCuenta(null,'tarjeta')">+ Tarjeta</button></div></div>`;
    },
    ingresos() {
      const I = S.ingresos;
      return backBar('Quincenas y presupuesto') + `<div class="card"><label>Nombre</label><input id="pNom" value="${esc(S.perfil.nombre)}">
        <div class="two"><div><label>1ra quincena (estimado)</label><input id="iQ1" inputmode="decimal" value="${I.q1 || ''}" placeholder="0"></div><div><label>2da quincena (estimado)</label><input id="iQ2" inputmode="decimal" value="${I.q2 || ''}" placeholder="0"></div></div>
        <div class="hint">Tu sueldo cambia: en "Quincenas" toca el ingreso de cada una para poner lo que esperas ese mes. Cuando te depositen, regístralo y se usa lo real.</div>
        <div class="two"><div><label>Día de la 1ra quincena</label><input id="iD1" inputmode="numeric" value="${I.diaQ1}"></div><div><label>2da: días antes de fin de mes</label><input id="iD2" inputmode="numeric" value="${I.finQ2}"></div></div>
        <div class="hint">Si cae en sábado o domingo se toma el viernes anterior.</div>
        <label>Equilibrar quincenas</label><select id="pE"><option value="1">Sí: adelantar pagos para que las quincenas queden parejas</option><option value="0" ${S.ajustes.equilibrar === false ? 'selected' : ''}>No: cada pago en la última quincena antes de que venza</option></select>
        <div class="two"><div><label>Presupuesto de gastos al mes</label><input id="pG" inputmode="decimal" value="${S.presupuesto.gastosMes || ''}" placeholder="0"></div><div><label>Pagar con días de anticipación</label><input id="pA" inputmode="numeric" value="${S.ajustes.anticipacion}"></div></div>
        <button class="btn block" style="margin-top:14px" onclick="App.saveIngresos()">Guardar</button></div>`;
    },
    avisos() {
      const a = S.ajustes, hs = (sel, from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i).map(h => `<option value="${h}" ${+sel === h ? 'selected' : ''}>${h}:00</option>`).join('');
      return backBar('Avisos del teléfono', 'Llegan aunque no tengas señal: los programa el propio teléfono.') + `<div class="card">
        <label>Recordatorio para anotar gastos</label><select id="aMod"><option value="si-no" ${a.modoGastos === 'si-no' ? 'selected' : ''}>Solo si ese día no anoté nada</option><option value="siempre" ${a.modoGastos === 'siempre' ? 'selected' : ''}>Todas las noches</option><option value="no" ${a.modoGastos === 'no' ? 'selected' : ''}>No avisarme</option></select>
        <div class="two"><div><label>Hora del recordatorio de gastos</label><select id="aHG">${hs(a.horaGastos, 17, 23)}</select></div><div><label>Hora del aviso de pagos</label><select id="aHP">${hs(a.horaPagos, 6, 13)}</select></div></div>
        <label>Avisos de pagos, cortes, quincena y revisión del domingo</label><select id="aOn"><option value="1" ${a.avisos !== false ? 'selected' : ''}>Activados</option><option value="0" ${a.avisos === false ? 'selected' : ''}>Desactivados</option></select>
        <div class="btns"><button class="btn" onclick="App.saveAvisos()">Guardar</button><button class="btn ghost" onclick="App.permisos()">Permitir notificaciones</button><button class="btn ghost" onclick="App.probarAviso()">Probar</button></div>
        <div class="hint">Si no te llegan: Ajustes de Android → Apps → Mis Finanzas → Batería → Sin restricciones.</div></div>
        <div class="card"><h2>En tu Google Nest</h2><p class="lead" style="margin-bottom:0">Conecta el respaldo en Google: tus pagos se escriben en Google Calendar con títulos que se escuchan bien. Pregunta "Ok Google, ¿qué tengo hoy?".</p></div>`;
    },
    google() {
      const g = S.google;
      return backBar('Respaldo en Google', 'Guarda una copia en tu Google Sheet y pone tus pagos en Google Calendar.') + `<div class="card">
        <label>Dirección del servicio (termina en /exec)</label><input id="gUrl" value="${esc(g.url)}" placeholder="https://script.google.com/macros/s/…/exec" autocapitalize="off" autocorrect="off">
        <label>Clave de acceso</label><input id="gTok" value="${esc(g.token)}" placeholder="se crea sola al conectar" autocapitalize="off">
        <div class="hint">La primera vez que conectas, tu hoja guarda esta clave y desde ahí solo acepta este teléfono. Si cambias de teléfono, copia la misma clave.</div>
        <div class="btns"><button class="btn" onclick="App.conectar()">Conectar y respaldar</button><button class="btn ghost" onclick="App.restaurar()">Restaurar desde Google</button></div>
        <div id="gRes">${g.ultimo ? `<div class="ok">Último respaldo: ${new Date(g.ultimo).toLocaleString('es-MX')}</div>` : ''}${syncErr ? `<div class="err">${esc(syncErr)}</div>` : ''}</div></div>
        <div class="card"><h2>Cómo instalar el servicio</h2><ol style="padding-left:20px;font-size:13.5px;line-height:1.6;margin:8px 0 0"><li>Crea una hoja nueva en Google Sheets llamada <b>Mis Finanzas APK</b>.</li><li>Extensiones → Apps Script. Pega el archivo <b>Code.gs</b> y guarda.</li><li>Implementar → Nueva implementación → Aplicación web. Ejecutar como: <b>Yo</b>. Acceso: <b>Cualquier usuario</b>.</li><li>Autoriza y copia la URL que termina en <b>/exec</b> aquí arriba.</li></ol></div>`;
    },
    reset() {
      return backBar('Empezar de cero') + `<div class="card"><p style="margin-top:0">Esto borra del teléfono tus movimientos, pagos, cortes y saldos, y vuelve a abrir la configuración inicial. Tu conexión con Google se conserva; el siguiente respaldo reemplaza lo que hay en tu hoja.</p><label>Escribe BORRAR para confirmar</label><input id="rst" autocapitalize="characters"><button class="btn danger block" style="margin-top:12px" onclick="App.reset()">Borrar todo y empezar de cero</button></div>`;
    }
  };
  const mesL = m => m ? E.MESL[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4) : '';

  /* ================= ASISTENTE INICIAL (en ceros) ================= */
  let WZ = 0;
  function wizard() {
    const c = id => E.cuenta(S, id) || {};
    const tarj = E.tarjetas(S).map(t => { const sg = E.corteSugerido(S, t.id, hoy()); const k = S.cortes.find(x => x.cuenta === t.id); return `<div class="bloque"><h3><span class="dot" style="background:${t.color}"></span>${esc(t.nombre)}</h3>
      <div class="two"><div><label>Pago para no generar intereses</label><input id="w_${t.id}_p" inputmode="decimal" placeholder="0" value="${k ? k.pago : ''}"></div><div><label>Fecha límite</label><input id="w_${t.id}_l" type="date" value="${k ? k.limite : sg.limite}"></div></div>
      <div class="two"><div><label>Saldo total (opcional)</label><input id="w_${t.id}_s" inputmode="decimal" placeholder="0" value="${k && k.saldo ? k.saldo : ''}"></div><div><label>Fecha de corte</label><input id="w_${t.id}_c" type="date" value="${k ? k.corte : sg.corte}"></div></div></div>`; }).join('');
    const steps = [
      () => `<div class="paso">Paso 1 de 4</div><h2>Empezamos en ceros</h2><p class="mute">Sin gastos, sin cargos y sin pagos registrados. Solo dime lo que debes hoy y lo que ganas; con eso reparto cada quincena desde ${E.label(hoy())}.</p>
        <label>Tu nombre</label><input id="w_nom" value="${esc(S.perfil.nombre)}">
        <div class="two"><div><label>1ra quincena (día ${S.ingresos.diaQ1})</label><input id="w_q1" inputmode="decimal" placeholder="0" value="${S.ingresos.q1 || ''}"></div><div><label>2da quincena (fin de mes)</label><input id="w_q2" inputmode="decimal" placeholder="0" value="${S.ingresos.q2 || ''}"></div></div>
        <div class="hint">Lo que esperas recibir. Si cambia mes a mes, después lo ajustas en cada quincena.</div>
        <label>¿Cuánto planeas gastar al mes? (comida, transporte, etc.)</label><input id="w_pg" inputmode="decimal" placeholder="0" value="${S.presupuesto.gastosMes || ''}">`,
      () => `<div class="paso">Paso 2 de 4</div><h2>Tus tarjetas hoy</h2><p class="mute">Copia de tu estado de cuenta o de la app del banco el <b>pago para no generar intereses</b> que tienes pendiente. Si ya lo pagaste o no debes nada, déjalo en blanco.</p>${tarj}`,
      () => `<div class="paso">Paso 3 de 4</div><h2>Préstamo, moto y pagos fijos</h2><p class="mute">Deja en blanco lo que no aplique.</p>
        <div class="bloque"><h3>Préstamo Mercado Pago</h3><div class="two"><div><label>Pago mensual</label><input id="w_pr_m" inputmode="decimal" placeholder="0" value="${c('prestamo').monto || ''}"></div><div><label>Pagos que faltan</label><input id="w_pr_n" inputmode="numeric" placeholder="0" value="${c('prestamo').pagos || ''}"></div></div><div class="two"><div><label>Próximo pago (mes)</label><input id="w_pr_d" type="month" value="${c('prestamo').desde}"></div><div><label>Pagar a más tardar el día</label><input id="w_pr_dia" inputmode="numeric" value="${c('prestamo').dia}"></div></div></div>
        <div class="bloque"><h3>Moto BMW</h3><div class="two"><div><label>Lo que debes hoy</label><input id="w_mo_s" inputmode="decimal" placeholder="0" value="${c('moto').saldo || ''}"></div><div><label>Liquidarla en</label><input id="w_mo_h" type="month" value="${c('moto').hasta}"></div></div><div class="two"><div><label>Primer abono (mes)</label><input id="w_mo_d" type="month" value="${c('moto').desde}"></div><div><label>Día del abono</label><input id="w_mo_dia" inputmode="numeric" value="${c('moto').dia}"></div></div></div>
        <div class="bloque"><h3>Pensión alimenticia</h3><div class="two"><div><label>Monto al mes</label><input id="w_pe_m" inputmode="decimal" placeholder="0" value="${c('pension').monto || ''}"></div><div><label>Primer mes a pagar</label><input id="w_pe_d" type="month" value="${c('pension').desde}"></div></div></div>
        <div class="bloque"><h3>Telcel y luz</h3><div class="two"><div><label>Telcel al mes</label><input id="w_te_m" inputmode="decimal" placeholder="0" value="${c('telcel').monto || ''}"></div><div><label>Primer mes</label><input id="w_te_d" type="month" value="${c('telcel').desde}"></div></div><div class="two"><div><label>Luz (cada 2 meses)</label><input id="w_lu_m" inputmode="decimal" placeholder="0" value="${c('luz').monto || ''}"></div><div><label>Próximo recibo (mes)</label><input id="w_lu_d" type="month" value="${c('luz').desde}"></div></div></div>`,
      () => `<div class="paso">Paso 4 de 4</div><h2>Listo para repartir</h2><p class="mute">Con esto calculo a qué quincena va cada pago y cuánto te queda libre. Todo se puede cambiar después en Más → Cuentas y deudas.</p>
        <div class="bloque"><h3>Avisos del teléfono</h3><p class="sm mute" style="margin:4px 0 0">Te aviso a las ${S.ajustes.horaGastos}:00 si no anotaste gastos, el día que toca pagar, el día después de cada corte y el domingo para tu revisión semanal.</p><div class="btns"><button class="btn ghost sm" onclick="App.permisos()">Permitir notificaciones</button></div></div>
        <div class="bloque"><h3>Respaldo en Google (opcional)</h3><p class="sm mute" style="margin:4px 0 0">Para tener copia en Google Sheets y tus pagos en Google Calendar y en tu Nest. Lo conectas después en Más → Respaldo en Google.</p></div>`
    ];
    return `<div class="wiz card" style="margin-top:6px">${steps[WZ]()}<div id="wErr"></div><div class="btns" style="margin-top:16px">${WZ ? '<button class="btn ghost" onclick="App.wzPrev()">Atrás</button>' : ''}<button class="btn" style="flex:1" onclick="App.wzNext()">${WZ === steps.length - 1 ? 'Empezar' : 'Siguiente'}</button></div></div>`;
  }
  function v(id) { const el = document.getElementById(id); return el ? el.value.trim() : ''; }
  function wzRead() {
    const c = id => E.cuenta(S, id);
    if (WZ === 0) { S.perfil.nombre = v('w_nom') || S.perfil.nombre; S.ingresos.q1 = num(v('w_q1')); S.ingresos.q2 = num(v('w_q2')); S.presupuesto.gastosMes = num(v('w_pg')); }
    if (WZ === 1) {
      for (const t of E.tarjetas(S)) {
        const p = num(v(`w_${t.id}_p`)), s = num(v(`w_${t.id}_s`)), l = v(`w_${t.id}_l`), co = v(`w_${t.id}_c`);
        S.cortes = S.cortes.filter(x => !(x.cuenta === t.id && x.inicial));
        if (p > 0 || s > 0) {
          if (!l || !co) throw new Error(`${t.nombre}: pon la fecha de corte y la fecha límite.`);
          if (co >= l) throw new Error(`${t.nombre}: la fecha de corte debe ser antes de la fecha límite.`);
          S.cortes.push({ id: uid(), cuenta: t.id, corte: co, limite: l, pago: p, minimo: 0, saldo: s, inicial: true, capturado: hoy() });
        }
      }
    }
    if (WZ === 2) {
      Object.assign(c('prestamo'), { monto: num(v('w_pr_m')), pagos: Math.round(num(v('w_pr_n'))), desde: v('w_pr_d') || c('prestamo').desde, dia: Math.round(num(v('w_pr_dia'))) || 1 });
      if (c('prestamo').monto > 0 && !c('prestamo').pagos) throw new Error('Préstamo: ¿cuántos pagos te faltan?');
      Object.assign(c('moto'), { saldo: num(v('w_mo_s')), hasta: v('w_mo_h') || c('moto').hasta, desde: v('w_mo_d') || c('moto').desde, dia: Math.round(num(v('w_mo_dia'))) || 28 });
      if (c('moto').saldo > 0 && c('moto').hasta < c('moto').desde) throw new Error('Moto: el mes para liquidarla debe ser después del primer abono.');
      Object.assign(c('pension'), { monto: num(v('w_pe_m')), desde: v('w_pe_d') || c('pension').desde });
      Object.assign(c('telcel'), { monto: num(v('w_te_m')), desde: v('w_te_d') || c('telcel').desde });
      Object.assign(c('luz'), { monto: num(v('w_lu_m')), desde: v('w_lu_d') || c('luz').desde });
    }
  }
  function wzNext() {
    try { wzRead(); } catch (e) { $('#wErr').innerHTML = `<div class="err">${esc(e.message)}</div>`; return; }
    persist();
    if (WZ < 3) { WZ++; render(); window.scrollTo(0, 0); return; }
    S.listo = true; S.inicio = S.inicio || hoy(); WZ = 0; VIEW = 'inicio'; save('Listo. Este es tu reparto de hoy.');
  }
  function wzPrev() { try { wzRead(); } catch (e) { } WZ = Math.max(0, WZ - 1); render(); }

  /* ================= HOJAS (formularios) ================= */
  function openSheet(html) { $('#sheetBody').innerHTML = html; $('#veil').style.display = 'block'; requestAnimationFrame(() => $('#sheet').classList.add('on')); }
  function closeSheet() { $('#sheet').classList.remove('on'); $('#veil').style.display = 'none'; }
  function sheetErr(m) { const e = $('#shErr'); if (e) e.innerHTML = `<div class="err">${esc(m)}</div>`; }
  const segH = (id, opts, cur) => `<div class="seg" id="${id}">${opts.map(([v, l]) => `<button data-v="${v}" class="${v === cur ? 'on' : ''}" onclick="App.segPick('${id}','${v}')">${l}</button>`).join('')}</div>`;
  const segVal = id => { const b = document.querySelector('#' + id + ' button.on'); return b ? b.dataset.v : ''; };
  let MV = {};
  function segPick(id, val) {
    document.querySelectorAll('#' + id + ' button').forEach(b => b.classList.toggle('on', b.dataset.v === val));
    if (id === 'mvTipo') { mvRead(); MV.tipo = val; sheetMovBody(); }
    if (id === 'mvMet') { mvRead(); MV.metodo = val; sheetMovBody(); }
    if (id === 'mvCompra') { mvRead(); MV.msi = val === 'msi' ? (MV.msi > 1 ? MV.msi : 3) : 1; sheetMovBody(); }
  }

  /* --- movimiento: gasto, ingreso, abono, ahorro (nuevo o editar) --- */
  function sheetMov(o) {
    o = o || {};
    if (o.id) { const x = S.movs.find(m => m.id === o.id); if (!x) return; MV = JSON.parse(JSON.stringify(x)); MV._edit = true; }
    else MV = Object.assign({ tipo: 'gasto', fecha: hoy(), metodo: 'efectivo', msi: 1, cat: '', sub: '' }, o);
    if (MV.tipo === 'gasto' && !MV.metodo) MV.metodo = 'efectivo';
    openSheet('<div id="mvBody"></div>'); sheetMovBody();
    setTimeout(() => { const m = $('#mvMonto'); if (m && !MV._edit) m.focus(); }, 260);
  }
  function mvRead() {
    if (!$('#mvMonto')) return;
    MV.monto = num(v('mvMonto')); MV.fecha = v('mvFecha') || MV.fecha; MV.concepto = v('mvCon');
    if ($('#mvSub')) MV.sub = v('mvSub');
    if ($('#mvMsi')) MV.msi = Math.max(2, Math.round(num(v('mvMsi'))) || 3);
    if ($('#mvQ')) MV.quincena = v('mvQ');
    if ($('#mvCta')) MV.cuenta = v('mvCta');
    if ($('#mvApt')) MV.cuenta = v('mvApt');
  }
  function sheetMovBody() {
    const t = MV.tipo, tarj = E.tarjetas(S);
    let h = `<h2>${MV._edit ? 'Editar movimiento' : 'Agregar'}</h2>`;
    if (!MV._edit || MV.tipo !== 'pago' || !MV.clave) h += segH('mvTipo', [['gasto', 'Gasto'], ['ingreso', 'Ingreso'], ['pago', 'Abono'], ['ahorro', 'Ahorro']].concat(t === 'retiro' ? [['retiro', 'Retiro']] : []), t);
    h += `<label>Monto</label><input id="mvMonto" class="big" inputmode="decimal" placeholder="$0" value="${MV.monto || ''}">`;
    if (t === 'gasto') {
      h += `<label>¿Cómo pagaste?</label>${segH('mvMet', [['efectivo', 'Efectivo'], ['debito', 'Débito']], E.esTarjeta(S, MV.metodo) ? '' : MV.metodo)}<div class="chips" style="margin-top:6px">${tarj.map(c => `<button class="${MV.metodo === c.id ? 'on' : ''}" onclick="App.segPickTc('${c.id}')">💳 ${esc(c.nombre)}</button>`).join('')}</div>`;
      if (E.esTarjeta(S, MV.metodo)) {
        h += `${segH('mvCompra', [['contado', 'De contado'], ['msi', 'A meses sin intereses']], +MV.msi > 1 ? 'msi' : 'contado')}`;
        if (+MV.msi > 1) h += `<label>¿A cuántos meses?</label><select id="mvMsi">${[3, 6, 9, 12, 18, 24].map(n => `<option ${+MV.msi === n ? 'selected' : ''}>${n}</option>`).join('')}</select>${MV.monto ? `<div class="hint">${MV.msi} pagos de ${M2(MV.monto / MV.msi)} en tus siguientes estados de cuenta.</div>` : ''}`;
        const card = E.cuenta(S, MV.metodo);
        h += `<div class="hint">Se suma al pago de ${esc(card.nombre)} del corte que le toca (corta el día ${card.corte}).</div>`;
      }
      h += `<label>Categoría</label><div class="chips">${Object.keys(E.GASTO_CATS).map(c => `<button class="${MV.cat === c ? 'on' : ''}" onclick="App.pickCat('${c}')">${c}</button>`).join('')}</div>`;
      if (MV.cat) h += `<label>Subcategoría</label><select id="mvSub"><option value="">—</option>${E.GASTO_CATS[MV.cat].map(s => `<option ${MV.sub === s ? 'selected' : ''}>${s}</option>`).join('')}</select>`;
    }
    if (t === 'ingreso') {
      const qs = P.qs.filter(q => q.fecha <= E.add(hoy(), 16) && q.fecha >= E.add(hoy(), -40));
      h += `<label>¿Qué es?</label><select id="mvQ"><option value="">Ingreso extra (bono, venta, aguinaldo…)</option>${qs.map(q => `<option value="${q.key}" ${MV.quincena === q.key ? 'selected' : ''}>Depósito de mi ${q.nombre}</option>`).join('')}</select>`;
    }
    if (t === 'pago') {
      const ab = S.cuentas.filter(c => c.tipo === 'tarjeta' || c.tipo === 'meta' || (c.tipo === 'fijo' && c.adelantos !== false && c.deuda));
      if (MV.clave) h += `<div class="hint">Pago de: ${esc(MV.concepto || MV.clave)}</div>`;
      else h += `<label>¿A qué deuda?</label><select id="mvCta">${ab.map(c => `<option value="${c.id}" ${MV.cuenta === c.id ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select><div class="hint">Un abono extra. En la moto baja los abonos que siguen; en una tarjeta baja tu saldo. El préstamo de Mercado Pago es fijo y no acepta adelantos.</div>`;
    }
    if (t === 'ahorro' || t === 'retiro') h += `<label>Apartado</label><select id="mvApt">${S.apartados.map(a => `<option ${MV.cuenta === a.nombre ? 'selected' : ''}>${esc(a.nombre)}</option>`).join('')}</select>${t === 'ahorro' ? '' : ''}`;
    h += `<div class="two"><div><label>Fecha</label><input id="mvFecha" type="date" value="${MV.fecha}" max="${E.add(hoy(), 1)}"></div><div><label>Nota (opcional)</label><input id="mvCon" value="${esc(MV.concepto || '')}" placeholder="${t === 'gasto' ? 'Tacos, gasolina…' : ''}"></div></div>`;
    h += `<div id="shErr"></div><div class="btns"><button class="btn" style="flex:1" onclick="App.saveMov()">Guardar</button>${MV._edit ? '<button class="btn danger" onclick="App.delMov()">Borrar</button>' : ''}</div>`;
    $('#mvBody').innerHTML = h;
  }
  function segPickTc(id) { mvRead(); MV.metodo = id; sheetMovBody(); }
  function pickCat(c) { mvRead(); MV.cat = c; MV.sub = ''; sheetMovBody(); }
  function saveMov() {
    mvRead(); const x = MV;
    if (!(x.monto > 0)) return sheetErr('Escribe el monto.');
    if (!x.fecha) return sheetErr('Pon la fecha.');
    if (x.fecha < S.inicio) return sheetErr('La fecha es anterior al inicio de tu plan (' + E.label(S.inicio) + ').');
    if (x.tipo === 'gasto' && !x.cat) return sheetErr('Elige una categoría.');
    if (x.tipo === 'pago' && !x.clave) { const c = E.cuenta(S, x.cuenta); if (c && c.tipo === 'fijo' && c.adelantos === false) return sheetErr('Este préstamo es de pago fijo: no acepta adelantos.'); }
    if (x.tipo === 'retiro') { const sal = E.sum(S.movs.filter(m => (m.tipo === 'ahorro' || m.tipo === 'retiro') && m.cuenta === x.cuenta && m.id !== x.id), m => m.tipo === 'ahorro' ? m.monto : -m.monto); if (x.monto > sal + 0.01) return sheetErr('En ese apartado solo tienes ' + M2(sal) + '.'); }
    const rec = { id: x.id || uid(), tipo: x.tipo, fecha: x.fecha, monto: E.r2(x.monto), concepto: x.concepto || '', creado: x.creado || Date.now() };
    if (x.tipo === 'gasto') Object.assign(rec, { metodo: x.metodo, msi: E.esTarjeta(S, x.metodo) ? Math.max(1, +x.msi || 1) : 1, cat: x.cat, sub: x.sub || '' });
    if (x.tipo === 'ingreso' && x.quincena) rec.quincena = x.quincena;
    if (x.tipo === 'pago') Object.assign(rec, { cuenta: x.cuenta, clave: x.clave || '', metodo: x.metodo || 'debito' });
    if (x.tipo === 'ahorro' || x.tipo === 'retiro') rec.cuenta = x.cuenta || (S.apartados[0] || {}).nombre || 'Ahorro';
    const i = S.movs.findIndex(m => m.id === rec.id); if (i >= 0) S.movs[i] = rec; else S.movs.push(rec);
    closeSheet(); save(x._edit ? 'Cambios guardados' : rec.tipo === 'gasto' ? `Gasto de ${M2(rec.monto)} anotado` : 'Guardado');
  }
  function delMov() { if (!confirmar('¿Borrar este movimiento?')) return; S.movs = S.movs.filter(m => m.id !== MV.id); closeSheet(); save('Movimiento borrado'); }
  const confirmar = t => window.confirm ? window.confirm(t) : true;

  /* --- pagar una obligación --- */
  function sheetPagar(clave) {
    const o = P.obligaciones.find(x => x.clave === clave); if (!o) return;
    const ps = S.movs.filter(m => m.tipo === 'pago' && m.clave === clave);
    const q = P.qs.find(x => x.key === o.q);
    openSheet(`<h2>${esc(o.nombre)}</h2><p class="lead">Vence el ${E.label(o.vence)}${o.corte ? ' · cortó el ' + E.label(o.corte) : ''} · se paga con tu ${esc(q ? q.nombre : '')}${o.estimado ? '<br>Monto estimado con tus compras. Captura el corte para usar el del banco.' : ''}</p>
      <div class="kv" style="margin-top:0"><div><span>Total</span><b class="num">${M2(o.monto)}</b></div><div><span>${o.estado === 'pagado' ? 'Pagado' : 'Falta'}</span><b class="num">${M2(o.estado === 'pagado' ? o.pagado : o.falta)}</b></div></div>
      ${o.estado !== 'pagado' ? `<label>¿Cuánto pagaste?</label><input id="pgM" class="big" inputmode="decimal" value="${o.falta}"><div class="hint">${o.parcial || o.tipo === 'meta' ? 'Puedes pagar una parte; lo que falte sigue pendiente.' : 'Si pagas menos, lo que falte sigue pendiente.'}</div>
      <div class="two"><div><label>Fecha</label><input id="pgF" type="date" value="${hoy()}"></div><div><label>Desde</label><select id="pgMet"><option value="debito">Débito / transferencia</option><option value="efectivo">Efectivo</option></select></div></div>
      <div id="shErr"></div><button class="btn block" style="margin-top:14px" onclick="App.savePago('${clave}')">Marcar como pagado</button>` : ''}
      ${ps.length ? `<label>Pagos registrados</label>${ps.map(p => `<div class="row"><div class="tx"><b>${M2(p.monto)}</b><span>${E.labelL(p.fecha)}</span></div><button class="btn danger sm" onclick="App.delPago('${p.id}')">Deshacer</button></div>`).join('')}` : ''}
      ${o.tipo === 'tarjeta' ? `<div class="btns"><button class="btn ghost sm" onclick="App.closeSheet();App.sheetCorte('${o.cuenta}','${o.corte}')">Capturar o corregir el corte</button></div>` : ''}`);
  }
  function savePago(clave) {
    const o = P.obligaciones.find(x => x.clave === clave), m = num(v('pgM')), f = v('pgF') || hoy();
    if (!(m > 0)) return sheetErr('Escribe el monto que pagaste.');
    if (f < S.inicio) return sheetErr('La fecha es anterior al inicio de tu plan.');
    S.movs.push({ id: uid(), tipo: 'pago', fecha: f, monto: E.r2(m), clave, cuenta: o.cuenta, concepto: o.nombre + ' · vence ' + E.label(o.vence), metodo: v('pgMet'), creado: Date.now() });
    closeSheet(); save(m + 0.009 >= o.falta ? o.nombre + ' pagado' : 'Pago parcial registrado · faltan ' + M2(o.falta - m));
  }
  function delPago(id) { if (!confirmar('¿Deshacer este pago? Vuelve a quedar pendiente.')) return; S.movs = S.movs.filter(m => m.id !== id); closeSheet(); save('Pago deshecho'); }

  /* --- capturar corte de tarjeta --- */
  function sheetCorte(id, corteISO) {
    const c = E.cuenta(S, id); let k = null, sg;
    if (corteISO) { k = S.cortes.find(x => x.cuenta === id && Math.abs(E.diff(x.corte, corteISO)) <= 12); const e = E.estados(S, c).find(x => x.corte === corteISO); sg = e ? { corte: e.corte, limite: e.limite, calc: e.calc } : E.corteSugerido(S, id, hoy()); }
    else { sg = E.corteSugerido(S, id, hoy()); k = sg.cap; }
    const val = (f, d) => k && k[f] != null && k[f] !== 0 ? k[f] : d;
    openSheet(`<h2>Corte de ${esc(c.nombre)}</h2><p class="lead">Copia los datos de tu estado de cuenta o de la app del banco. Al guardar, el plan usa estos montos y fechas.</p>
      <div class="two"><div><label>Fecha de corte</label><input id="ctC" type="date" value="${val('corte', sg.corte)}"></div><div><label>Fecha límite de pago</label><input id="ctL" type="date" value="${val('limite', sg.limite)}"></div></div>
      <label>Pago para no generar intereses</label><input id="ctP" class="big" inputmode="decimal" placeholder="$0" value="${val('pago', '')}">
      ${sg.calc > 0 ? `<div class="hint">En la app llevas ${M2(sg.calc)} en compras para este corte.</div>` : ''}
      <div class="two"><div><label>Pago mínimo</label><input id="ctM" inputmode="decimal" placeholder="0" value="${val('minimo', '')}"></div><div><label>Saldo total</label><input id="ctS" inputmode="decimal" placeholder="0" value="${val('saldo', '')}"></div></div>
      ${k ? '<div class="hint">Ya capturaste este corte; al guardar se reemplaza.</div>' : ''}
      <div id="shErr"></div><div class="btns"><button class="btn" style="flex:1" onclick="App.saveCorte('${id}','${k ? k.id : ''}')">Guardar corte</button>${k ? `<button class="btn danger" onclick="App.delCorte('${k.id}')">Borrar</button>` : ''}</div>`);
  }
  function saveCorte(id, kid) {
    const co = v('ctC'), l = v('ctL'), p = num(v('ctP'));
    if (!co || !l) return sheetErr('Pon la fecha de corte y la fecha límite.');
    if (co >= l) return sheetErr('La fecha de corte debe ser antes de la fecha límite.');
    if (!(p >= 0) || v('ctP') === '') return sheetErr('Escribe el pago para no generar intereses (0 si no debes).');
    S.cortes = S.cortes.filter(x => x.id !== kid && !(x.cuenta === id && Math.abs(E.diff(x.corte, co)) <= 12));
    S.cortes.push({ id: kid || uid(), cuenta: id, corte: co, limite: l, pago: E.r2(p), minimo: E.r2(num(v('ctM'))), saldo: E.r2(num(v('ctS'))), capturado: hoy() });
    closeSheet(); save(`Corte guardado · paga ${M2(p)} antes del ${E.label(l)}`);
  }
  function delCorte(kid) { if (!confirmar('¿Borrar este corte? Se vuelve a estimar con tus compras.')) return; S.cortes = S.cortes.filter(x => x.id !== kid); closeSheet(); save('Corte borrado'); }

  /* --- ingreso esperado de una quincena --- */
  function sheetIngresoQ(k) {
    const q = P.quincenas.find(x => x.key === k); if (!q) return;
    openSheet(`<h2>${esc(q.nombre)}</h2><p class="lead">Depósito el ${E.labelL(q.fecha)}.</p>
      <label>Lo que esperas recibir</label><input id="iqE" class="big" inputmode="decimal" value="${(S.ingresos.est || {})[k] != null ? S.ingresos.est[k] : ''}" placeholder="${M(q.n === 1 ? S.ingresos.q1 : S.ingresos.q2)}">
      <div class="hint">Vacío = usar tu estimado de siempre (${M(q.key.endsWith('-1') ? S.ingresos.q1 : S.ingresos.q2)}).${q.ingresoReal > 0 ? ' Ya registraste el depósito real: ' + M2(q.ingresoReal) + '.' : ''}</div>
      <div class="btns"><button class="btn" style="flex:1" onclick="App.saveIngresoQ('${k}')">Guardar</button>${q.fecha <= hoy() && !(q.ingresoReal > 0) ? `<button class="btn ghost" onclick="App.closeSheet();App.sheetMov({tipo:'ingreso',quincena:'${k}'})">Registrar depósito</button>` : ''}</div>`);
  }
  function saveIngresoQ(k) { const t = v('iqE'); S.ingresos.est = S.ingresos.est || {}; if (t === '') delete S.ingresos.est[k]; else S.ingresos.est[k] = num(t); closeSheet(); save('Ingreso actualizado'); }

  /* --- cuentas --- */
  function sheetCuenta(id, tipoNuevo) {
    const c = id ? E.cuenta(S, id) : { id: '', tipo: tipoNuevo, nombre: '', monto: 0, dia: 1, cada: 1, desde: E.ymAdd(E.ym(hoy()), 1), pagos: 0, saldo: 0, hasta: E.ymAdd(E.ym(hoy()), 12), limite: 0, corte: 1, pago: 20, color: '#556B5F' };
    let h = `<h2>${id ? esc(c.nombre) : 'Nueva cuenta'}</h2><label>Nombre</label><input id="cuN" value="${esc(c.nombre)}">`;
    if (c.tipo === 'tarjeta') h += `<div class="two"><div><label>Día de corte</label><input id="cuC" inputmode="numeric" value="${c.corte}"></div><div><label>Día límite de pago</label><input id="cuP" inputmode="numeric" value="${c.pago}"></div></div><label>Límite de crédito</label><input id="cuL" inputmode="decimal" value="${c.limite || ''}">`;
    if (c.tipo === 'fijo') h += `<div class="two"><div><label>Monto</label><input id="cuM" inputmode="decimal" value="${c.monto || ''}" placeholder="0"></div><div><label>Día límite</label><input id="cuD" inputmode="numeric" value="${c.dia}"></div></div>
      <div class="two"><div><label>Cada cuántos meses</label><select id="cuK"><option value="1" ${+c.cada === 1 ? 'selected' : ''}>Cada mes</option><option value="2" ${+c.cada === 2 ? 'selected' : ''}>Cada 2 meses</option><option value="12" ${+c.cada === 12 ? 'selected' : ''}>Cada año</option></select></div><div><label>Primer mes</label><input id="cuF" type="month" value="${c.desde}"></div></div>
      <label>Número de pagos (0 = sin fin)</label><input id="cuN2" inputmode="numeric" value="${c.pagos || 0}"><div class="hint">Día 31 = último día del mes.${c.id === 'prestamo' ? ' Pago fijo: no acepta adelantos.' : ''}${c.parcial ? ' Acepta pagos parciales.' : ''}</div>`;
    if (c.tipo === 'meta') h += `<label>Lo que debes</label><input id="cuS" inputmode="decimal" value="${c.saldo || ''}" placeholder="0"><div class="two"><div><label>Primer abono</label><input id="cuF" type="month" value="${c.desde}"></div><div><label>Liquidar en</label><input id="cuH" type="month" value="${c.hasta}"></div></div><label>Día del abono</label><input id="cuD" inputmode="numeric" value="${c.dia}"><div class="hint">Lo que falta se reparte entre los meses que quedan. Si abonas de más, bajan los abonos que siguen.</div>`;
    h += `<div id="shErr"></div><div class="btns"><button class="btn" style="flex:1" onclick="App.saveCuenta('${id || ''}','${c.tipo}')">Guardar</button>${id && !['bancomer', 'oro', 'free', 'mp', 'prestamo', 'moto', 'pension', 'telcel', 'luz'].includes(id) ? `<button class="btn danger" onclick="App.delCuenta('${id}')">Borrar</button>` : ''}</div>`;
    openSheet(h);
  }
  function saveCuenta(id, tipo) {
    const nombre = v('cuN'); if (!nombre) return sheetErr('Ponle nombre.');
    let c = id ? E.cuenta(S, id) : null;
    if (!c) { c = { id: 'c' + uid(), tipo, color: ['#556B5F', '#7A4E9C', '#2E7D8C', '#9C5A2E'][S.cuentas.length % 4] }; S.cuentas.push(c); }
    c.nombre = nombre;
    if (tipo === 'tarjeta') Object.assign(c, { corte: Math.round(num(v('cuC'))) || 1, pago: Math.round(num(v('cuP'))) || 1, limite: num(v('cuL')) });
    if (tipo === 'fijo') Object.assign(c, { monto: num(v('cuM')), dia: Math.round(num(v('cuD'))) || 1, cada: +v('cuK') || 1, desde: v('cuF') || c.desde, pagos: Math.round(num(v('cuN2'))) });
    if (tipo === 'meta') { Object.assign(c, { saldo: num(v('cuS')), desde: v('cuF'), hasta: v('cuH'), dia: Math.round(num(v('cuD'))) || 28 }); if (c.hasta < c.desde) return sheetErr('El mes para liquidar debe ser después del primer abono.'); }
    closeSheet(); save('Guardado · plan recalculado');
  }
  function delCuenta(id) { if (S.movs.some(m => m.cuenta === id || m.metodo === id)) return sheetErr('Tiene movimientos registrados: pon su monto en 0 en lugar de borrarla.'); S.cuentas = S.cuentas.filter(c => c.id !== id); closeSheet(); save('Cuenta borrada'); }

  /* --- cargos recurrentes --- */
  function sheetRec(rid, card) {
    const r = rid ? S.recurrentes.find(x => x.id === rid) : { nombre: '', cuenta: card, monto: '', dia: 1, cada: 1, mes: 1, activo: true };
    openSheet(`<h2>${rid ? 'Cargo recurrente' : 'Nuevo cargo recurrente'}</h2><p class="lead">Se cobra solo a tu tarjeta (streaming, gimnasio, seguros). Se suma al pago del corte que le toca.</p>
      <label>Nombre</label><input id="rcN" value="${esc(r.nombre)}" placeholder="Gimnasio, Netflix…"><div class="two"><div><label>Monto</label><input id="rcM" inputmode="decimal" value="${r.monto}"></div><div><label>Día del cargo</label><input id="rcD" inputmode="numeric" value="${r.dia}"></div></div>
      <div class="two"><div><label>Tarjeta</label><select id="rcT">${E.tarjetas(S).map(c => `<option value="${c.id}" ${r.cuenta === c.id ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select></div><div><label>Frecuencia</label><select id="rcK"><option value="1">Mensual</option><option value="12" ${+r.cada === 12 ? 'selected' : ''}>Anual</option></select></div></div>
      <label>Mes (si es anual)</label><select id="rcMes">${E.MESL.map((m, i) => `<option value="${i + 1}" ${+r.mes === i + 1 ? 'selected' : ''}>${m}</option>`).join('')}</select>
      <label>Estado</label><select id="rcA"><option value="1">Activo</option><option value="0" ${r.activo === false ? 'selected' : ''}>Pausado</option></select>
      <div id="shErr"></div><div class="btns"><button class="btn" style="flex:1" onclick="App.saveRec('${rid || ''}')">Guardar</button>${rid ? `<button class="btn danger" onclick="App.delRec('${rid}')">Borrar</button>` : ''}</div>`);
  }
  function saveRec(rid) {
    const o = { id: rid || uid(), nombre: v('rcN'), monto: num(v('rcM')), dia: Math.round(num(v('rcD'))) || 1, cuenta: v('rcT'), cada: +v('rcK'), mes: +v('rcMes'), activo: v('rcA') === '1', desde: hoy() };
    if (!o.nombre || !(o.monto > 0)) return sheetErr('Pon nombre y monto.');
    const old = S.recurrentes.find(x => x.id === rid); if (old) o.desde = old.desde || hoy();
    S.recurrentes = S.recurrentes.filter(x => x.id !== rid).concat([o]); closeSheet(); save('Cargo recurrente guardado');
  }
  function delRec(rid) { S.recurrentes = S.recurrentes.filter(x => x.id !== rid); closeSheet(); save('Cargo borrado'); }

  /* --- ahorro --- */
  function sheetApartado() { openSheet(`<h2>Nuevo apartado</h2><label>Nombre</label><input id="apN" placeholder="Navidad, mantenimiento moto…"><label>Meta (opcional)</label><input id="apM" inputmode="decimal"><div id="shErr"></div><button class="btn block" style="margin-top:14px" onclick="App.saveApartado()">Guardar</button>`); }
  function saveApartado() { const n = v('apN'); if (!n) return sheetErr('Ponle nombre.'); S.apartados.push({ nombre: n, meta: num(v('apM')) }); closeSheet(); save('Apartado creado'); }
  function delApartado(i) { const a = S.apartados[i]; if (S.movs.some(m => m.cuenta === a.nombre)) return toast('Tiene movimientos: retira primero su saldo.'); S.apartados.splice(i, 1); save('Apartado borrado'); }

  /* ---------- acciones sueltas ---------- */
  function sinGastos() { S.marcas.sinGastos = hoy(); save('Anotado: hoy no gastaste nada'); }
  function revisionHecha() { S.marcas.revision = hoy(); go('inicio'); save('Revisión terminada · te la vuelvo a pedir en 7 días'); }
  function saveIngresos() {
    S.perfil.nombre = v('pNom') || S.perfil.nombre;
    Object.assign(S.ingresos, { q1: num(v('iQ1')), q2: num(v('iQ2')), diaQ1: Math.min(28, Math.max(1, Math.round(num(v('iD1'))) || 14)), finQ2: Math.min(10, Math.max(0, Math.round(num(v('iD2'))))) });
    S.presupuesto.gastosMes = num(v('pG')); S.ajustes.equilibrar = v('pE') !== '0'; S.ajustes.anticipacion = Math.min(7, Math.max(0, Math.round(num(v('pA')))));
    back(); save('Guardado · plan recalculado');
  }
  function saveAvisos() { Object.assign(S.ajustes, { modoGastos: v('aMod'), horaGastos: +v('aHG'), horaPagos: +v('aHP'), avisos: v('aOn') === '1' }); back(); save('Avisos guardados'); }
  async function permisos() { try { const r = await nat('permissions'); toast(r.notifications ? 'Notificaciones permitidas' : 'Actívalas en Ajustes de Android'); } catch (e) { toast(e.message); } }
  async function probarAviso() { try { await nat('testAlert'); toast('Te mandé un aviso de prueba'); } catch (e) { toast(e.message); } }
  async function conectar() {
    const url = v('gUrl'); let tok = v('gTok');
    if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(url)) { $('#gRes').innerHTML = '<div class="err">La dirección debe empezar con https://script.google.com/ y terminar en /exec</div>'; return; }
    if (!tok) tok = Array.from({ length: 24 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 56)]).join('');
    S.google.url = url; S.google.token = tok; persist();
    $('#gRes').innerHTML = '<div class="ok">Conectando…</div>';
    try { const r = await nat('sync', 'ping', JSON.stringify({ url, token: tok })); syncErr = ''; await push(); $('#gRes').innerHTML = `<div class="ok">Conectado a "${esc(r.hoja || 'tu hoja')}". ${syncErr ? '' : 'Respaldo y Calendar al día.'}</div>${syncErr ? `<div class="err">${esc(syncErr)}</div>` : ''}`; $('#gTok').value = tok; }
    catch (e) { syncErr = e.message; $('#gRes').innerHTML = `<div class="err">${esc(e.message)}</div>`; }
    syncUi();
  }
  async function restaurar() {
    const url = v('gUrl'), tok = v('gTok');
    if (!url || !tok) { $('#gRes').innerHTML = '<div class="err">Escribe la dirección y la clave que usaste en tu otro teléfono.</div>'; return; }
    if (!confirmar('Esto reemplaza lo que hay en este teléfono con tu último respaldo. ¿Continuar?')) return;
    try {
      const r = await nat('sync', 'pull', JSON.stringify({ url, token: tok }));
      if (!r.state) throw new Error('Tu hoja todavía no tiene respaldo.');
      S = r.state; S.google = { url, token: tok }; S.sincronizado = S.editado; persist(); load(); recalc(); go('inicio'); pushAlarms(); toast('Datos restaurados');
    } catch (e) { $('#gRes').innerHTML = `<div class="err">${esc(e.message)}</div>`; }
  }
  function reset() {
    if (v('rst').toUpperCase() !== 'BORRAR') return toast('Escribe BORRAR para confirmar');
    const g = S.google; S = E.nuevoEstado(hoy()); S.google = { url: g.url, token: g.token }; WZ = 0; SUB = null; VIEW = 'inicio'; save('Todo en ceros');
  }
  let toastT; function toast(m) { const t = $('#toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(() => t.style.display = 'none', 3800); }

  /* ---------- arranque ---------- */
  function init() {
    load(); recalc();
    document.querySelectorAll('#nav [data-v]').forEach(b => b.onclick = () => go(b.dataset.v));
    document.querySelector('#nav [data-add]').onclick = () => sheetMov({ tipo: 'gasto' });
    $('#veil').onclick = closeSheet;
    render(); pushAlarms();
    if (dirty()) syncSoon(1500);
    setInterval(() => { const d = hoy(); if (P.hoy !== d) { recalc(); render(); pushAlarms(); } }, 60000);
  }
  const VIEWS = { inicio: vInicio, plan: vPlan, tarjetas: vTarjetas, mas: vMas };
  document.addEventListener('DOMContentLoaded', init);
  return { go, sub, back, sheetMov, sheetPagar, sheetCorte, sheetCuenta, sheetIngresoQ, sheetRec, sheetApartado, segPick, segPickTc, pickCat, saveMov, delMov, savePago, delPago, saveCorte, delCorte,
    saveIngresoQ, saveCuenta, delCuenta, saveRec, delRec, saveApartado, delApartado, sinGastos, revisionHecha, saveIngresos, saveAvisos, permisos, probarAviso, conectar, restaurar, reset,
    wzNext, wzPrev, toggleQ, closeSheet, syncTap, get S() { return S; }, get P() { return P; } };
})();
