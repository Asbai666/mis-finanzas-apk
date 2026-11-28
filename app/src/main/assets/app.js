/* Mis Finanzas · interfaz. Guarda todo en el teléfono y lo respalda en tu Google Sheet. */
const App = (() => {
  'use strict';
  const A = window.Android || null;
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const M = n => E.money(n), M2 = n => E.money2(n);
  const num = v => { const n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : 0; };
  const filled = id => { const el = document.getElementById(id); return !!el && el.value.trim() !== ''; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const hoy = () => E.todayISO();
  const CARDS0 = ['bancomer', 'oro', 'free', 'mp', 'prestamo', 'moto', 'pension', 'telcel', 'luz'];
  let S, P, VIEW = 'inicio', SUB = null, SUBARG = null;

  const IC = {
    gasto: '<svg class="ico" viewBox="0 0 24 24"><path d="M6 7h12l-1 13H7z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg>',
    pagar: '<svg class="ico" viewBox="0 0 24 24"><path d="M20 12H4M14 6l6 6-6 6"/></svg>',
    corte: '<svg class="ico" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3 10h18M15 15h3"/></svg>',
    ingreso: '<svg class="ico" viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg>'
  };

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
    if (!S.listo && WZ > 0) { wzPrev(); return true; }
    if (SUB && S.listo) { back(); return true; }
    if (VIEW !== 'inicio' && S.listo) { go('inicio'); return true; }
    return false;
  };
  function openFrom(kind) {
    if (!S.listo) return;
    if (kind === 'gastos') { go('inicio'); sheetMov({ tipo: 'gasto' }); }
    else if (kind === 'revision') sub('revision');
    else if (kind === 'corte') go('tarjetas');
    else if (kind === 'pagar' || kind === 'vence') go('pagos');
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
    if (!A || !A.setAlarms || !S.listo) return;
    const ok = [E.add(hoy(), -1), hoy()].filter(f => S.movs.some(x => x.tipo === 'gasto' && !x.inicial && x.fecha === f) || S.marcas.sinGastos === f);
    try { A.setAlarms(JSON.stringify({ avisos: E.avisos(S, P), ok })); } catch (e) { }
  }

  /* ---------- respaldo en Google (Apps Script) ---------- */
  let syncT = null, syncing = false, syncErr = '';
  const dirty = () => S.google.url && (S.sincronizado || 0) < (S.editado || 0);
  function syncSoon(ms) { if (!S.google.url || !A) return syncUi(); clearTimeout(syncT); syncT = setTimeout(push, ms || 2500); syncUi(); }
  function payload() {
    const pag = E.pagadoPor(S), qn = k => (P.qs.find(q => q.key === k) || {}).nombre || '';
    return {
      state: S, eventos: E.eventos(S, P),
      hojas: {
        movimientos: S.movs.slice().sort((a, b) => a.fecha < b.fecha ? 1 : -1).map(x => [x.fecha, tipoN(x), x.concepto || '', x.cat || '', x.sub || '', metN(x.metodo || x.cuenta), x.monto, +x.msi > 1 ? x.msi : '', x.quincena ? qn(x.quincena) : '']),
        plan: P.obligaciones.filter(o => o.vence <= E.add(hoy(), 200)).map(o => [o.pagarEl, qn(o.q), o.nombre, o.monto, o.vence, o.corte || '', o.estado, pag[o.clave] || 0, o.estimado ? 'estimado' : o.auto ? 'cargo automático' : '']),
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
    b.className = 'chip';
    if (!S.google.url) { t.textContent = 'Sin respaldo'; return; }
    if (syncing) { b.classList.add('pend'); t.textContent = 'Guardando'; return; }
    if (syncErr) { b.classList.add('err'); t.textContent = 'Sin respaldo'; return; }
    if (dirty()) { b.classList.add('pend'); t.textContent = 'Pendiente'; return; }
    b.classList.add('ok'); t.textContent = 'Respaldado';
  }
  function syncTap() { if (!S.listo) return; if (!S.google.url) return sub('google'); if (syncErr) toast(syncErr); push(); }

  /* ---------- navegación ---------- */
  function go(v) { VIEW = v; SUB = null; render(); window.scrollTo(0, 0); }
  function sub(s, arg) { SUB = s; SUBARG = arg; render(); window.scrollTo(0, 0); }
  function back() { SUB = null; render(); }
  const DIAS = { Dom: 'Domingo', Lun: 'Lunes', Mar: 'Martes', 'Mié': 'Miércoles', Jue: 'Jueves', Vie: 'Viernes', 'Sáb': 'Sábado' };
  function render() {
    document.querySelectorAll('section.view').forEach(x => x.classList.remove('on'));
    $('#nav').style.display = S.listo ? '' : 'none';
    const nombre = (S.perfil.nombre || '').split(' ')[0];
    $('#saludo').textContent = S.listo ? 'Hola' + (nombre ? ', ' + nombre : '') : 'Mis Finanzas';
    $('#subsal').textContent = S.listo ? E.labelL(hoy()).replace(/^\S+/, d => DIAS[d] || d) : 'Configuración inicial';
    if (!S.listo) { $('#v-sub').classList.add('on'); $('#v-sub').innerHTML = wizard(); syncUi(); return; }
    document.querySelectorAll('#nav [data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === VIEW && !SUB));
    if (SUB) { $('#v-sub').classList.add('on'); $('#v-sub').innerHTML = (SUBS[SUB] || (() => ''))(SUBARG); }
    else { const el = $('#v-' + VIEW); el.classList.add('on'); el.innerHTML = VIEWS[VIEW](); }
    syncUi();
  }
  const backBar = (t, lead) => `<div style="display:flex;align-items:center;gap:10px;margin:6px 0 14px"><button class="btn gh sm" onclick="App.back()">‹ Atrás</button><h2 style="font-size:22px;font-weight:800">${esc(t)}</h2></div>${lead ? `<p class="lead" style="margin:-4px 4px 14px">${lead}</p>` : ''}`;
  const ini = s => esc(String(s || '?').replace(/^(TC|Préstamo)\s+/i, '').trim().slice(0, 2).toUpperCase());
  const colorDe = id => { const c = E.cuenta(S, id); return c && c.color ? c.color : null; };
  const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16); const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(v * f)))); return '#' + c.map(v => v.toString(16).padStart(2, '0')).join(''); };

  /* ================= INICIO ================= */
  function vInicio() {
    const q = P.actual, T = E.pendientes(S, P);
    let h = '';
    if (q) {
      const ing = q.ingreso + q.extras, tot = Math.max(ing, q.totPagos + q.gastos + Math.max(0, q.ahorro), 1), w = v => Math.max(0, v) / tot * 100;
      h += `<div class="hero"><div class="l">${q.libre < 0 ? 'Te falta para cubrir la quincena' : 'Libre esta quincena'}</div>
        <div class="big ${q.libre < 0 ? 'neg' : ''}">${M(q.libre)}</div>
        <div class="s">${q.libre > 0 ? `<b>${M(q.porDia)} por día</b> · ` : ''}${q.diasRest} ${q.diasRest === 1 ? 'día' : 'días'} para tu siguiente depósito</div>
        <div class="bar"><b class="b-pag" style="width:${w(q.totPagos)}%"></b><b class="b-gas" style="width:${w(q.gastos)}%"></b><b class="b-aho" style="width:${w(q.ahorro)}%"></b><b class="b-lib" style="width:${w(Math.max(0, q.libre))}%"></b></div>
        <div class="stats"><div><span><i class="b-lib"></i>Ingreso</span><b>${M(ing)}</b></div><div><span><i class="b-pag"></i>Pagos</span><b>${M(q.totPagos)}</b></div><div><span><i class="b-gas"></i>Gastado</span><b>${M(q.gastos)}</b></div></div></div>`;
    }
    h += `<div class="quick"><button onclick="App.sheetMov({tipo:'gasto'})"><span class="ic">${IC.gasto}</span>Gasto</button><button onclick="App.sheetElegirPago()"><span class="ic">${IC.pagar}</span>Pagar</button><button onclick="App.sheetElegirCorte()"><span class="ic">${IC.corte}</span>Corte</button><button onclick="App.sheetMov({tipo:'ingreso'${q ? `,quincena:'${q.key}'` : ''}})"><span class="ic">${IC.ingreso}</span>Ingreso</button></div>`;
    const avisos = T.filter(t => t.k !== 'pago');
    if (avisos.length) h += `<div class="h2">Atiende primero</div>` + avisos.map(alertItem).join('');
    h += `<div class="h2">Tus tarjetas<button class="btn gh sm" onclick="App.go('tarjetas')">Ver todas</button></div><div class="carr">${E.tarjetas(S).map(c => plastico(E.tarjeta(S, c.id, hoy(), P))).join('')}</div>`;
    if (q) {
      const pend = q.pagos.filter(o => !o.auto);
      h += `<div class="h2">Pagos de esta quincena<span class="r">${M(q.porPagar)} por pagar</span></div><div class="list">${pend.length ? pend.map(obRow).join('') : '<div class="empty">No tienes pagos en esta quincena.</div>'}</div>`;
    }
    return h;
  }
  function alertItem(t) {
    const o = t.o, a = (c, tit, sub, bt) => `<div class="alert ${c}"><div class="tx"><b>${esc(tit)}</b><span>${esc(sub)}</span></div><div class="bt">${bt}</div></div>`;
    switch (t.k) {
      case 'vencido': return a('r', `Venció ${o.nombre}`, `${M2(o.falta)} · venció el ${E.label(o.vence)}`, `<button class="btn sm" onclick="App.sheetPagar('${o.clave}')">Pagar</button>`);
      case 'corte': return a('w', `Captura el corte de ${t.c.nombre}`, `cortó el ${E.label(t.e.corte)} · vence el ${E.label(t.e.limite)}`, `<button class="btn sm" onclick="App.sheetCorte('${t.c.id}')">Capturar</button>`);
      case 'deposito': return a('g', 'Registra tu depósito', `${t.q.nombre} · uso el estimado de ${M(t.q.ingresoEst)}`, `<button class="btn sm" onclick="App.sheetMov({tipo:'ingreso',quincena:'${t.q.key}'})">Registrar</button>`);
      case 'gastos': return a('', '¿Ya anotaste tus gastos de hoy?', 'No tienes ningún gasto registrado hoy.', `<button class="btn sm" onclick="App.sheetMov({tipo:'gasto'})">Anotar</button><button class="btn gh sm" onclick="App.sinGastos()">No gasté</button>`);
      case 'revision': return a('', 'Revisión semanal', t.rv.ultima ? `la última fue hace ${t.rv.hace} días` : '10 minutos para encontrar lo que no anotaste', `<button class="btn sm" onclick="App.sub('revision')">Revisar</button>`);
    }
    return '';
  }
  function plastico(t, full) {
    const c = t.c, pp = t.proxPago, col = c.color || '#3A4660';
    return `<button class="plast ${full ? 'full' : ''}" style="background:linear-gradient(135deg,${col},${shade(col, .55)})" onclick="App.sub('tarjeta','${c.id}')">
      <div class="n">${esc(c.nombre)}<small>corta ${c.corte} · paga ${c.pago}</small></div>
      <div class="sl">Saldo</div><div class="sv">${M(t.saldo)}</div>
      <div class="pp">${pp ? `Pagar ${M(pp.falta)} antes del ${E.label(pp.vence)}` : 'Sin pagos pendientes'}${t.porCapturar.length ? ' · falta capturar corte' : ''}</div>
      <div class="u"><b style="width:${Math.min(100, t.uso)}%"></b></div></button>`;
  }
  function obRow(o) {
    const col = colorDe(o.cuenta);
    const st = o.estado === 'pagado' ? '<span class="tg ok">Pagado</span>' : o.vencido ? '<span class="tg r">Vencido</span>' : o.estado === 'parcial' ? `<span class="tg w">Llevas ${M(o.pagado)}</span>` : o.estimado ? '<span class="tg">Estimado</span>' : o.auto ? '<span class="tg">Automático</span>' : '';
    return `<div class="it ${o.estado === 'pagado' ? 'paid' : ''}" onclick="App.sheetPagar('${o.clave}')"><div class="av" style="${col ? `background:${col};color:#fff` : ''}">${ini(o.nombre)}</div><div class="tx"><b>${esc(o.nombre)}</b><span>vence ${E.label(o.vence)} ${st}</span></div><div class="am">${M(o.estado === 'pagado' ? o.pagado : o.falta)}${o.estado === 'parcial' ? `<small>de ${M(o.monto)}</small>` : ''}</div></div>`;
  }

  /* ================= PAGOS (por quincena) ================= */
  let verPagados = false;
  function vPagos() {
    const Q = P.quincenas.slice(0, 8);
    return `<div class="h2" style="margin-top:8px">Pagos por quincena</div>
      <div class="seg"><button class="${verPagados ? '' : 'on'}" onclick="App.verPag(false)">Pendientes</button><button class="${verPagados ? 'on' : ''}" onclick="App.verPag(true)">Todos</button></div>
      <p class="lead" style="margin:8px 4px 14px">Cada pago va en la última quincena que llega antes de que venza. Toca un pago para pagarlo completo o en partes.</p>` +
      Q.map(q => {
        const L = q.pagos.filter(o => verPagados || o.estado !== 'pagado');
        return `<div class="qcard"><div class="qh"><h3>${esc(q.nombre.replace(' quincena de', ' quincena ·'))}</h3>${q.actual ? '<span class="tg ok">Actual</span>' : `<span class="mu" style="font-size:14px;font-weight:700">${E.label(q.fecha)}</span>`}</div>
          <div class="qs"><div onclick="App.sheetIngresoQ('${q.key}')"><span>Ingreso ✎</span><b>${M(q.ingreso + q.extras)}</b></div><div><span>Pagos</span><b>${M(q.totPagos)}</b></div><div><span>Libre</span><b class="${q.libre < 0 ? 'neg' : 'pos'}">${M(q.libre)}</b></div></div>
          ${q.libre < 0 ? `<div class="hint warn">Faltan ${M(-q.libre)}. Puedes pagar una parte ahora y el resto después, o bajar el abono a la moto.</div>` : ''}
          <div class="list">${L.length ? L.map(obRow).join('') : '<div class="empty">Todo pagado.</div>'}</div></div>`;
      }).join('');
  }
  function verPag(v) { verPagados = v; render(); }

  /* ================= TARJETAS ================= */
  function vTarjetas() {
    const T = E.tarjetas(S).map(c => E.tarjeta(S, c.id, hoy(), P));
    const tot = E.sum(T, t => t.saldo), lim = E.sum(T, t => t.c.limite || 0);
    return `<div class="h2" style="margin-top:8px">Tarjetas de crédito</div>
      <div class="stats" style="margin-bottom:14px"><div><span>Debes</span><b>${M(tot)}</b></div><div><span>Límite</span><b>${M(lim)}</b></div><div><span>Uso</span><b class="${lim && tot / lim > .3 ? 'warn' : ''}">${lim ? Math.round(tot / lim * 100) : 0}%</b></div></div>` +
      T.map(t => plastico(t, true) + `<div class="btns" style="margin:-4px 0 20px"><button class="btn sm" onclick="App.sheetCorte('${t.c.id}')">Capturar corte</button>${t.proxPago ? `<button class="btn gh sm" onclick="App.sheetPagar('${t.proxPago.clave}')">Pagar</button>` : ''}<button class="btn gh sm" onclick="App.sheetMov({tipo:'gasto',metodo:'${t.c.id}'})">Compra</button></div>`).join('');
  }
  function sTarjeta(id) {
    const t = E.tarjeta(S, id, hoy(), P), c = t.c;
    const est = t.estados.filter(e => e.limite >= E.add(hoy(), -70) && (e.corte <= (t.prox ? t.prox.corte : hoy()) || e.monto > 0)).slice(0, 8);
    const capS = (S.cortes || []).filter(k => k.cuenta === id).sort((a, b) => a.corte < b.corte ? 1 : -1)[0];
    return backBar(c.nombre) + plastico(t, true) +
      `<div class="kv" style="margin-top:0"><div><span>Disponible</span><b>${M(t.disponible)}</b></div><div><span>Uso del límite</span><b class="${t.uso > 30 ? 'warn' : ''}">${t.uso}%</b></div>${capS ? `<div><span>Saldo al corte ${E.label(capS.corte)}</span><b>${M(capS.saldo)}</b></div><div><span>Pago mínimo</span><b>${capS.minimo ? M(capS.minimo) : '—'}</b></div>` : ''}</div>
      <div class="h2">Estados de cuenta</div><div class="list">${est.map(e => {
        const st = e.ob && e.ob.estado === 'pagado' ? '<span class="tg ok">Pagado</span>' : e.ob && e.ob.estado === 'parcial' ? `<span class="tg w">Llevas ${M(e.ob.pagado)}</span>` : e.cap ? '<span class="tg ok">Capturado</span>' : e.corte < hoy() ? '<span class="tg w">Por capturar</span>' : t.prox && e.corte === t.prox.corte ? '<span class="tg">En curso</span>' : '<span class="tg">Próximo</span>';
        return `<div class="it" onclick="App.sheetCorte('${id}','${e.corte}')"><div class="tx"><b>Corte ${E.label(e.corte)} → paga ${E.label(e.limite)}</b><span>${st}</span></div><div class="am">${M(e.monto)}${e.cap ? '' : '<small>compras</small>'}</div></div>`;
      }).join('') || '<div class="empty">Sin cortes.</div>'}</div>
      <div class="h2">Compras del periodo<span class="r">${t.prox ? 'corta ' + E.label(t.prox.corte) : ''}</span></div><div class="list">${t.periodo.length ? t.periodo.map(movRow).join('') : '<div class="empty">Sin compras desde el último corte.</div>'}</div>
      <div class="h2">Meses sin intereses</div><div class="list">${t.msi.length ? t.msi.map(m => `<div class="it" onclick="App.sheetMov({id:'${m.mov.id}'})"><div class="tx"><b>${esc(m.mov.concepto || m.mov.cat || 'Compra')}</b><span>${M2(m.mensual)} al mes · faltan ${m.faltan}</span></div><div class="am">${M(m.resta)}</div></div>`).join('') : '<div class="empty">Ninguna compra a meses.</div>'}</div>
      <div class="h2">Cargos recurrentes<button class="btn gh sm" onclick="App.sheetRec(null,'${id}')">+ Agregar</button></div><div class="list">${S.recurrentes.filter(r => r.cuenta === id).map(recRow).join('') || '<div class="empty">Ninguno.</div>'}</div>
      <div class="btns"><button class="btn gh" onclick="App.sheetCuenta('${id}')">Editar datos de la tarjeta</button></div>`;
  }
  const recRow = r => `<div class="it" onclick="App.sheetRec('${r.id}')"><div class="av" style="${colorDe(r.cuenta) ? `background:${colorDe(r.cuenta)};color:#fff` : ''}">${ini(r.nombre)}</div><div class="tx"><b>${esc(r.nombre)}</b><span>${metN(r.cuenta)} · ${+r.cada === 12 ? 'cada año en ' + E.MESL[(+r.mes || 1) - 1] : 'cada mes'}, día ${r.dia}${r.activo === false ? ' · pausado' : ''}</span></div><div class="am">${M(r.monto)}</div></div>`;

  /* ================= MENÚ ================= */
  function vMas() {
    const it = (t, s, on) => `<div class="it" onclick="${on}"><div class="tx"><b>${t}</b><span>${s}</span></div><span class="mu" style="font-size:24px">›</span></div>`;
    const rv = E.revision(S, hoy());
    return `<div class="h2" style="margin-top:8px">Registros</div><div class="list">
      ${it('Movimientos', S.movs.filter(x => !x.inicial).length + ' registrados · editar o borrar', "App.sub('movs')")}
      ${it('Revisión semanal', rv.vacios + ' días sin gastos en 2 semanas', "App.sub('revision')")}
      ${it('Ahorro', 'apartar, retirar y apartados', "App.sub('ahorro')")}</div>
      <div class="h2">Configuración</div><div class="list">
      ${it('Cargos recurrentes', S.recurrentes.length + ' · suscripciones y cargos automáticos', "App.sub('recurrentes')")}
      ${it('Deudas y pagos fijos', 'préstamo, moto, pensión, servicios', "App.sub('cuentas')")}
      ${it('Tarjetas', 'límite, corte y día de pago', "App.sub('cuentasT')")}
      ${it('Quincenas y presupuesto', 'lo que ganas y lo que planeas gastar', "App.sub('ingresos')")}
      ${it('Avisos del teléfono', 'gastos ' + S.ajustes.horaGastos + ':00 · pagos ' + S.ajustes.horaPagos + ':00', "App.sub('avisos')")}
      ${it('Respaldo en Google', S.google.url ? 'conectado' : 'sin conectar', "App.sub('google')")}
      ${it('Volver a capturar todo', 'repite la configuración inicial', "App.rehacer()")}
      ${it('Empezar de cero', 'borra todo lo registrado', "App.sub('reset')")}</div>
      <p class="mu" style="text-align:center;font-size:13px;margin-top:18px">Mis Finanzas · Asbai Jiménez (AJM)</p>`;
  }
  const tipoN = x => x.inicial ? 'Saldo inicial' : ({ gasto: 'Gasto', ingreso: x.quincena ? 'Quincena' : 'Ingreso extra', pago: x.clave ? 'Pago' : 'Abono', ahorro: 'Ahorro', retiro: 'Retiro de ahorro' }[x.tipo] || x.tipo);
  function metN(id) { if (!id) return ''; const c = E.cuenta(S, id); return c ? c.nombre : id === 'efectivo' ? 'Efectivo' : id === 'debito' ? 'Débito' : id; }
  function movRow(x) {
    const sign = x.tipo === 'ingreso' || x.tipo === 'retiro' ? '+' : '';
    const det = [tipoN(x), x.cat && x.tipo === 'gasto' && !x.inicial ? x.cat : '', metN(x.metodo || x.cuenta), +x.msi > 1 ? x.msi + ' meses' : ''].filter(Boolean).join(' · ');
    const col = colorDe(x.metodo || x.cuenta);
    return `<div class="it" onclick="App.sheetMov({id:'${x.id}'})"><div class="av" style="${col ? `background:${col};color:#fff` : ''}">${ini(x.cat || tipoN(x))}</div><div class="tx"><b>${esc(x.concepto || (x.tipo === 'gasto' ? x.sub || x.cat : tipoN(x)) || 'Movimiento')}</b><span>${esc(det)}</span></div><div class="am ${sign ? 'pos' : ''}">${sign}${M2(x.monto)}</div></div>`;
  }
  const mesL = m => m ? E.MESL[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4) : '';
  const SUBS = {
    tarjeta: sTarjeta,
    movs() {
      const L = S.movs.slice().sort((a, b) => a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : (b.creado || 0) - (a.creado || 0));
      const g = {}; L.forEach(x => (g[x.fecha] = g[x.fecha] || []).push(x));
      return backBar('Movimientos', 'Toca uno para editarlo o borrarlo.') +
        (Object.keys(g).map(f => `<div class="h2">${E.labelL(f)}</div><div class="list">${g[f].map(movRow).join('')}</div>`).join('') || '<div class="empty">Aún no registras nada.</div>');
    },
    revision() {
      const r = E.revision(S, hoy());
      return backBar('Revisión semanal') +
        `<div class="list" style="padding:14px 16px"><ol style="margin:0;padding-left:22px;line-height:1.65"><li>Abre la app de <b>cada tarjeta</b> y revisa las compras.</li><li>Revisa tu <b>débito</b>: transferencias y retiros.</li><li>Los días en <b class="warn">amarillo</b> no tienen gastos: agrega lo que falte.</li><li>Si una tarjeta ya cortó, <b>captura el corte</b>.</li></ol></div>
        <div class="stats" style="grid-template-columns:1fr 1fr;margin:12px 0"><div><span>Días sin gastos</span><b>${r.vacios}</b></div><div><span>Gastado</span><b>${M(r.total)}</b></div></div>` +
        (r.dias.map(d => { const vac = !d.gastos && !d.sinGastos; return `<div class="dia ${vac ? 'vac' : ''}"><div class="h"><div class="tx"><b>${E.labelL(d.fecha)}${d.hoy ? ' · hoy' : ''}</b><span class="mu" style="font-size:14px">${d.gastos ? d.gastos + (d.gastos === 1 ? ' gasto · ' : ' gastos · ') + M(d.total) : d.sinGastos ? 'no gastaste' : 'sin gastos'}</span></div><button class="btn sm" onclick="App.sheetMov({tipo:'gasto',fecha:'${d.fecha}'})">+ Gasto</button></div>${d.items.map(x => `<div class="r" onclick="App.sheetMov({id:'${x.id}'})"><span>${esc(x.concepto || x.sub || x.cat || tipoN(x))} <span class="mu">· ${esc(metN(x.metodo || x.cuenta))}</span></span><b>${M2(x.monto)}</b></div>`).join('')}</div>`; }).join('') || '<div class="empty">Aún no hay días para revisar.</div>') +
        `<button class="btn bk" style="margin-top:8px" onclick="App.revisionHecha()">Terminé mi revisión</button>`;
    },
    ahorro() {
      const sal = {}; S.movs.filter(x => x.tipo === 'ahorro' || x.tipo === 'retiro').forEach(x => { sal[x.cuenta || 'Ahorro'] = (sal[x.cuenta || 'Ahorro'] || 0) + (x.tipo === 'ahorro' ? x.monto : -x.monto); });
      const tot = Object.values(sal).reduce((a, b) => a + b, 0);
      return backBar('Ahorro', 'Al apartar, el dinero sale de tu quincena; al retirar, regresa.') +
        `<div class="hero"><div class="l">Tu ahorro</div><div class="big">${M(tot)}</div></div><div class="list">${S.apartados.map((a, i) => { const s = sal[a.nombre] || 0; return `<div class="it"><div class="tx"><b>${esc(a.nombre)}</b><span>${a.meta ? Math.round(s / a.meta * 100) + '% de ' + M(a.meta) : 'sin meta'}</span></div><div class="am">${M(s)}</div><button class="btn gh sm" onclick="App.delApartado(${i})">✕</button></div>`; }).join('')}</div>
        <div class="btns"><button class="btn" onclick="App.sheetMov({tipo:'ahorro'})">Apartar</button><button class="btn gh" onclick="App.sheetMov({tipo:'retiro'})">Retirar</button><button class="btn gh" onclick="App.sheetApartado()">+ Apartado</button></div>`;
    },
    recurrentes() {
      return backBar('Cargos recurrentes', 'Suscripciones y cargos que se cobran solos. Si es a tarjeta, se suma al pago del corte que le toca; si es a débito, se descuenta de la quincena.') +
        `<div class="list">${S.recurrentes.map(recRow).join('') || '<div class="empty">No tienes cargos recurrentes.</div>'}</div><button class="btn bk" style="margin-top:14px" onclick="App.sheetRec()">+ Agregar cargo recurrente</button>`;
    },
    cuentas() {
      const L = S.cuentas.filter(c => c.tipo !== 'tarjeta');
      const desc = c => c.tipo === 'meta' ? (+c.saldo ? `debes ${M(c.saldo)} · liquidar en ${mesL(c.hasta)}` : 'en ceros') : (+c.monto ? `${M(c.monto)} ${+c.cada === 2 ? 'cada 2 meses' : +c.cada === 12 ? 'al año' : 'al mes'} · día ${c.dia}${+c.pagos ? ' · ' + c.pagos + ' pagos' : ''}` : 'en ceros');
      return backBar('Deudas y pagos fijos', 'Una cuenta en $0 no genera pagos.') +
        `<div class="list">${L.map(c => `<div class="it" onclick="App.sheetCuenta('${c.id}')"><div class="av">${ini(c.nombre)}</div><div class="tx"><b>${esc(c.nombre)}</b><span>${esc(desc(c))}</span></div><span class="mu" style="font-size:24px">›</span></div>`).join('')}</div>
        <div class="btns"><button class="btn gh" onclick="App.sheetCuenta(null,'fijo')">+ Pago fijo</button><button class="btn gh" onclick="App.sheetCuenta(null,'meta')">+ Deuda</button></div>`;
    },
    cuentasT() {
      return backBar('Tarjetas') + `<div class="list">${E.tarjetas(S).map(c => `<div class="it" onclick="App.sheetCuenta('${c.id}')"><div class="av" style="background:${c.color};color:#fff">${ini(c.nombre)}</div><div class="tx"><b>${esc(c.nombre)}</b><span>corte ${c.corte} · pago ${c.pago} · límite ${M(c.limite)}</span></div><span class="mu" style="font-size:24px">›</span></div>`).join('')}</div><button class="btn gh bk" style="margin-top:14px" onclick="App.sheetCuenta(null,'tarjeta')">+ Agregar tarjeta</button>`;
    },
    ingresos() {
      const I = S.ingresos;
      return backBar('Quincenas y presupuesto') + `<label>Tu nombre</label><input id="pNom" value="${esc(S.perfil.nombre)}">
        <div class="two"><div><label>1ra quincena</label><input id="iQ1" inputmode="decimal" value="${I.q1 || ''}" placeholder="$0"></div><div><label>2da quincena</label><input id="iQ2" inputmode="decimal" value="${I.q2 || ''}" placeholder="$0"></div></div>
        <div class="hint">Lo que esperas recibir normalmente. Para un mes distinto, toca "Ingreso" en esa quincena (Pagos).</div>
        <div class="two"><div><label>Día de la 1ra quincena</label><input id="iD1" inputmode="numeric" value="${I.diaQ1}"></div><div><label>2da: días antes de fin de mes</label><input id="iD2" inputmode="numeric" value="${I.finQ2}"></div></div>
        <label>Gastos al mes (comida, transporte…)</label><input id="pG" inputmode="decimal" value="${S.presupuesto.gastosMes || ''}" placeholder="$0">
        <label>Equilibrar quincenas</label><select id="pE"><option value="1">Sí, adelantar pagos para que queden parejas</option><option value="0" ${S.ajustes.equilibrar === false ? 'selected' : ''}>No</option></select>
        <label>Pagar con días de anticipación</label><input id="pA" inputmode="numeric" value="${S.ajustes.anticipacion}">
        <button class="btn bk" style="margin-top:18px" onclick="App.saveIngresos()">Guardar</button>`;
    },
    avisos() {
      const a = S.ajustes, hs = (sel, from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i).map(h => `<option value="${h}" ${+sel === h ? 'selected' : ''}>${h}:00</option>`).join('');
      return backBar('Avisos del teléfono', 'Los programa el teléfono: llegan aunque no tengas internet.') + `
        <label>Recordatorio para anotar gastos</label><select id="aMod"><option value="si-no" ${a.modoGastos === 'si-no' ? 'selected' : ''}>Solo si ese día no anoté nada</option><option value="siempre" ${a.modoGastos === 'siempre' ? 'selected' : ''}>Todas las noches</option><option value="no" ${a.modoGastos === 'no' ? 'selected' : ''}>No avisarme</option></select>
        <div class="two"><div><label>Hora (gastos)</label><select id="aHG">${hs(a.horaGastos, 17, 23)}</select></div><div><label>Hora (pagos)</label><select id="aHP">${hs(a.horaPagos, 6, 13)}</select></div></div>
        <label>Pagos, cortes, quincena y revisión</label><select id="aOn"><option value="1">Activados</option><option value="0" ${a.avisos === false ? 'selected' : ''}>Desactivados</option></select>
        <div class="btns"><button class="btn" onclick="App.saveAvisos()">Guardar</button><button class="btn gh" onclick="App.probarAviso()">Probar</button></div>
        <button class="btn gh bk" style="margin-top:10px" onclick="App.permisos()">Permitir notificaciones</button>
        <div class="hint">Si no llegan: Ajustes de Android → Apps → Mis Finanzas → Batería → Sin restricciones.</div>`;
    },
    google() {
      const g = S.google;
      return backBar('Respaldo en Google', 'Copia en tu Google Sheet y tus pagos en Google Calendar (y en tu Nest).') + `
        <label>Dirección del servicio (termina en /exec)</label><input id="gUrl" value="${esc(g.url)}" placeholder="https://script.google.com/macros/s/…/exec" autocapitalize="off" autocorrect="off">
        <label>Clave de acceso</label><input id="gTok" value="${esc(g.token)}" placeholder="se crea sola al conectar" autocapitalize="off">
        <div class="hint">Tu hoja guarda esta clave la primera vez. Si cambias de teléfono, usa la misma.</div>
        <div class="btns"><button class="btn" onclick="App.conectar()">Conectar</button><button class="btn gh" onclick="App.restaurar()">Restaurar</button></div>
        <div id="gRes">${g.ultimo ? `<div class="ok">Último respaldo: ${new Date(g.ultimo).toLocaleString('es-MX')}</div>` : ''}${syncErr ? `<div class="err">${esc(syncErr)}</div>` : ''}</div>`;
    },
    reset() {
      return backBar('Empezar de cero') + `<p>Borra del teléfono tus movimientos, pagos, cortes y saldos, y abre otra vez la configuración inicial. La conexión con Google se conserva.</p><label>Escribe BORRAR para confirmar</label><input id="rst" autocapitalize="characters"><button class="btn dg bk" style="margin-top:14px" onclick="App.reset()">Borrar todo</button>`;
    }
  };

  /* ================= CONFIGURACIÓN INICIAL ================= */
  let WZ = 0;
  const TARJ = () => E.tarjetas(S);
  const pasos = () => ['ingresos'].concat(TARJ().map(t => 'tc:' + t.id), ['deudas', 'recurrentes', 'listo']);
  function wizard() {
    const L = pasos(), p = L[WZ], c = id => E.cuenta(S, id) || {};
    let h = `<div class="wz"><div class="step">${L.map((_, i) => `<i class="${i <= WZ ? 'on' : ''}"></i>`).join('')}</div>`;
    if (p === 'ingresos') h += `<h2>Empezamos en ceros</h2><p class="lead">Sin gastos ni cargos registrados. Dime lo que ganas y lo que debes hoy, y reparto cada quincena desde aquí.</p>
      <label>Tu nombre</label><input id="w_nom" value="${esc(S.perfil.nombre)}">
      <div class="two"><div><label>1ra quincena <em>*</em></label><input id="w_q1" inputmode="decimal" placeholder="$0" value="${S.ingresos.q1 || ''}"></div><div><label>2da quincena <em>*</em></label><input id="w_q2" inputmode="decimal" placeholder="$0" value="${S.ingresos.q2 || ''}"></div></div>
      <div class="hint">Lo que te depositan normalmente (día ${S.ingresos.diaQ1} y fin de mes).</div>
      <label>¿Cuánto gastas al mes en comida, transporte, etc.?</label><input id="w_pg" inputmode="decimal" placeholder="$0" value="${S.presupuesto.gastosMes || ''}">`;
    else if (p.startsWith('tc:')) h += wzTarjeta(p.slice(3));
    else if (p === 'deudas') h += `<h2>Préstamo, moto y pagos fijos</h2><p class="lead">Deja en blanco lo que no aplique.</p>
      <div class="sec">Préstamo Mercado Pago</div><div class="two"><div><label>Pago mensual</label><input id="w_pr_m" inputmode="decimal" placeholder="$0" value="${c('prestamo').monto || ''}"></div><div><label>Pagos que faltan</label><input id="w_pr_n" inputmode="numeric" placeholder="0" value="${c('prestamo').pagos || ''}"></div></div><div class="two"><div><label>Mes del próximo pago</label><input id="w_pr_d" type="month" value="${c('prestamo').desde}"></div><div><label>Pagar antes del día</label><input id="w_pr_dia" inputmode="numeric" value="${c('prestamo').dia}"></div></div>
      <div class="sec">Moto BMW</div><div class="two"><div><label>Lo que debes hoy</label><input id="w_mo_s" inputmode="decimal" placeholder="$0" value="${c('moto').saldo || ''}"></div><div><label>Liquidarla en</label><input id="w_mo_h" type="month" value="${c('moto').hasta}"></div></div><div class="two"><div><label>Primer abono</label><input id="w_mo_d" type="month" value="${c('moto').desde}"></div><div><label>Día del abono</label><input id="w_mo_dia" inputmode="numeric" value="${c('moto').dia}"></div></div>
      <div class="sec">Pensión alimenticia</div><div class="two"><div><label>Al mes</label><input id="w_pe_m" inputmode="decimal" placeholder="$0" value="${c('pension').monto || ''}"></div><div><label>Primer mes</label><input id="w_pe_d" type="month" value="${c('pension').desde}"></div></div>
      <div class="sec">Telcel</div><div class="two"><div><label>Al mes</label><input id="w_te_m" inputmode="decimal" placeholder="$0" value="${c('telcel').monto || ''}"></div><div><label>Primer mes</label><input id="w_te_d" type="month" value="${c('telcel').desde}"></div></div>
      <div class="sec">Luz (cada 2 meses)</div><div class="two"><div><label>Monto</label><input id="w_lu_m" inputmode="decimal" placeholder="$0" value="${c('luz').monto || ''}"></div><div><label>Próximo recibo</label><input id="w_lu_d" type="month" value="${c('luz').desde}"></div></div>`;
    else if (p === 'recurrentes') h += `<h2>Cargos recurrentes</h2><p class="lead">Lo que se cobra solo cada mes o cada año: streaming, gimnasio, seguros, apps. Elige con qué tarjeta se paga cada uno.</p>
      <div class="list" style="margin-bottom:6px">${S.recurrentes.map(r => `<div class="it"><div class="av" style="${colorDe(r.cuenta) ? `background:${colorDe(r.cuenta)};color:#fff` : ''}">${ini(r.nombre)}</div><div class="tx"><b>${esc(r.nombre)}</b><span>${metN(r.cuenta)} · ${+r.cada === 12 ? 'anual' : 'mensual'}, día ${r.dia}</span></div><div class="am">${M(r.monto)}</div><button class="btn gh sm" onclick="App.wzDelRec('${r.id}')">✕</button></div>`).join('') || '<div class="empty">Aún no agregas ninguno.</div>'}</div>
      <div class="sec">Agregar cargo</div>
      <div class="chips" style="margin-top:10px">${['Netflix', 'Spotify', 'Gimnasio', 'Disney+', 'Amazon Prime', 'YouTube Premium', 'Google One', 'Seguro'].map(n => `<button onclick="document.getElementById('wr_n').value='${n}'">${n}</button>`).join('')}</div>
      <label>Nombre</label><input id="wr_n" placeholder="Netflix, gimnasio…">
      <div class="two"><div><label>Monto</label><input id="wr_m" inputmode="decimal" placeholder="$0"></div><div><label>Día del cargo</label><input id="wr_d" inputmode="numeric" placeholder="1"></div></div>
      <label>¿Con qué se paga?</label><select id="wr_t">${TARJ().map(t => `<option value="${t.id}">💳 ${esc(t.nombre)}</option>`).join('')}<option value="debito">Débito (cuenta de nómina)</option></select>
      <div class="two"><div><label>Frecuencia</label><select id="wr_k"><option value="1">Cada mes</option><option value="12">Cada año</option></select></div><div><label>Mes (si es anual)</label><select id="wr_mes">${E.MESL.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('')}</select></div></div>
      <button class="btn gh bk" style="margin-top:14px" onclick="App.wzAddRec()">+ Agregar este cargo</button>`;
    else if (p === 'listo') h += `<h2>Todo listo</h2><p class="lead">Con esto reparto cada quincena: a qué quincena va cada pago y cuánto te queda libre. Todo se cambia después en Menú.</p>
      <div class="box"><b>Avisos del teléfono</b><div class="hint">A las ${S.ajustes.horaGastos}:00 si no anotaste gastos, el día que toca pagar, el día después de cada corte y el domingo para tu revisión.</div><button class="btn gh bk" style="margin-top:10px" onclick="App.permisos()">Permitir notificaciones</button></div>
      <div class="box"><b>Respaldo en Google (opcional)</b><div class="hint">Copia en Google Sheets y tus pagos en Google Calendar y tu Nest. Se conecta en Menú → Respaldo en Google.</div></div>`;
    h += `<div id="wErr"></div><div class="btns" style="margin-top:22px">${WZ ? '<button class="btn gh" style="flex:0 0 auto" onclick="App.wzPrev()">Atrás</button>' : ''}<button class="btn" onclick="App.wzNext()">${p === 'listo' ? 'Empezar' : 'Siguiente'}</button></div></div>`;
    return h;
  }
  function wzTarjeta(id) {
    const t = E.cuenta(S, id), k = S.cortes.find(x => x.cuenta === id && x.inicial) || {};
    const sg = E.corteSugerido(S, id, hoy());
    const ini0 = S.movs.filter(m => m.inicial && (m.metodo === id || m.cuenta === id));
    const ya = E.sum(ini0.filter(m => m.tipo === 'pago'), m => m.monto), msi = ini0.find(m => m.noSaldo), act = ini0.find(m => m.tipo === 'gasto' && !m.noSaldo);
    const vacia = k.sinSaldo === true;
    const vv = (x, d) => x != null && x !== '' ? x : d;
    return `<h2 style="display:flex;align-items:center;gap:10px"><span style="width:16px;height:16px;border-radius:5px;background:${t.color}"></span>${esc(t.nombre)}</h2>
      <p class="lead">Abre la app de tu banco y copia los datos de tu último estado de cuenta. Los marcados con <em style="color:var(--wa);font-style:normal">*</em> son obligatorios.</p>
      <label class="check"><input type="checkbox" id="w_vacia" ${vacia ? 'checked' : ''} onchange="App.wzRefresh()">No debo nada en esta tarjeta</label>
      <div class="sec">Datos de la tarjeta</div>
      <label>Límite de crédito <em>*</em></label><input id="w_lim" inputmode="decimal" value="${t.limite || ''}" placeholder="$0">
      <div class="two"><div><label>Día de corte <em>*</em></label><input id="w_dc" inputmode="numeric" value="${t.corte}" onchange="App.wzRefresh()"></div><div><label>Día límite de pago <em>*</em></label><input id="w_dp" inputmode="numeric" value="${t.pago}" onchange="App.wzRefresh()"></div></div>
      ${vacia ? '' : `<div class="sec">Último estado de cuenta</div>
      <div class="two"><div><label>Fecha de corte <em>*</em></label><input id="w_fc" type="date" value="${vv(k.corte, sg.corte)}"></div><div><label>Fecha límite <em>*</em></label><input id="w_fl" type="date" value="${vv(k.limite, sg.limite)}"></div></div>
      <label>Saldo al corte <em>*</em></label><input id="w_sc" inputmode="decimal" class="big" placeholder="$0" value="${vv(k.saldo, '')}">
      <div class="hint">En tu app bancaria aparece como "Saldo al corte".</div>
      <label>Pago para no generar intereses <em>*</em></label><input id="w_pni" inputmode="decimal" placeholder="$0" value="${vv(k.pago, '')}">
      <div class="hint">Si no aparece, es el saldo al corte menos lo que tengas a meses sin intereses.</div>
      <label>Pago mínimo <em>*</em></label><input id="w_min" inputmode="decimal" placeholder="$0" value="${vv(k.minimo, '')}">
      <div class="sec">Hoy</div>
      ${vv(k.limite, sg.limite) < hoy() ? '<div class="hint warn">La fecha límite de este corte ya pasó. Si ya lo pagaste, escribe cuánto en "¿Ya pagaste algo?"; lo que falte aparece como vencido.</div>' : ''}
      <label>¿Ya pagaste algo de este corte?</label><input id="w_ya" inputmode="decimal" placeholder="$0" value="${ya || ''}">
      <label>Saldo actual (lo que debes hoy)</label><input id="w_act" inputmode="decimal" placeholder="$0" value="${k.saldoHoy || ''}">
      <div class="hint">Sirve para contar lo que compraste después del corte. ${act ? 'Ahora cuento ' + M(act.monto) + ' en compras después del corte.' : ''}</div>
      <div class="sec">Meses sin intereses que ya tienes</div>
      <div class="two"><div><label>Mensualidad total</label><input id="w_msm" inputmode="decimal" placeholder="$0" value="${msi ? E.r2(msi.monto / msi.msi) : ''}"></div><div><label>Meses que faltan</label><input id="w_msn" inputmode="numeric" placeholder="0" value="${msi ? msi.msi : ''}"></div></div>
      <div class="hint">Después de este corte. Así los siguientes pagos ya las incluyen.</div>`}`;
  }
  function v(id) { const el = document.getElementById(id); return el ? el.value.trim() : ''; }
  function wzReadTarjeta(id, strict) {
    const t = E.cuenta(S, id), vacia = $('#w_vacia') && $('#w_vacia').checked;
    const lim = num(v('w_lim')), dc = Math.round(num(v('w_dc'))), dp = Math.round(num(v('w_dp')));
    if (strict) {
      if (!(lim > 0)) throw new Error('Escribe el límite de crédito.');
      if (!(dc >= 1 && dc <= 31) || !(dp >= 1 && dp <= 31)) throw new Error('Revisa el día de corte y el día límite (1 a 31).');
    }
    Object.assign(t, { limite: lim || t.limite, corte: dc || t.corte, pago: dp || t.pago });
    S.cortes = S.cortes.filter(x => !(x.cuenta === id && x.inicial));
    S.movs = S.movs.filter(m => !(m.inicial && (m.metodo === id || m.cuenta === id)));
    if (vacia) { S.cortes.push({ id: uid(), cuenta: id, corte: E.corteSugerido(S, id, hoy()).corte, limite: E.corteSugerido(S, id, hoy()).limite, pago: 0, minimo: 0, saldo: 0, inicial: true, sinSaldo: true, capturado: hoy() }); return; }
    if (!$('#w_fc')) return;
    const fc = v('w_fc'), fl = v('w_fl');
    if (strict) {
      if (!fc || !fl) throw new Error('Pon la fecha de corte y la fecha límite.');
      if (fc >= fl) throw new Error('La fecha de corte debe ser antes de la fecha límite.');
      if (!filled('w_sc')) throw new Error('Escribe el saldo al corte (o marca "No debo nada").');
      if (!filled('w_pni')) throw new Error('Escribe el pago para no generar intereses.');
      if (!filled('w_min')) throw new Error('Escribe el pago mínimo (0 si no aparece).');
      if (num(v('w_pni')) > num(v('w_sc')) + 0.01) throw new Error('El pago para no generar intereses no puede ser mayor que el saldo al corte.');
      if (filled('w_msm') !== filled('w_msn')) throw new Error('Meses sin intereses: pon la mensualidad y los meses que faltan.');
    }
    if (!fc || !fl) return;
    const sc = E.r2(num(v('w_sc'))), pni = E.r2(num(v('w_pni'))), ya = E.r2(num(v('w_ya'))), act = E.r2(num(v('w_act')));
    S.cortes.push({ id: uid(), cuenta: id, corte: fc, limite: fl, pago: pni, minimo: E.r2(num(v('w_min'))), saldo: sc, saldoHoy: filled('w_act') ? act : '', inicial: true, capturado: hoy() });
    if (ya > 0) {
      const e = E.estados(S, t).find(x => x.corte === fc);
      S.movs.push({ id: uid(), tipo: 'pago', fecha: hoy(), monto: ya, clave: e ? e.clave : '', cuenta: id, concepto: 'Pagado antes de usar la app', metodo: 'debito', inicial: true, creado: Date.now() });
    }
    if (filled('w_act')) {
      const despues = E.r2(act - sc + ya);
      if (despues > 0) S.movs.push({ id: uid(), tipo: 'gasto', fecha: hoy() > fc ? hoy() : E.add(fc, 1), monto: despues, metodo: id, msi: 1, cat: 'Otros', sub: '', concepto: 'Compras después del corte (saldo inicial)', inicial: true, creado: Date.now() });
    }
    const msm = num(v('w_msm')), msn = Math.round(num(v('w_msn')));
    if (msm > 0 && msn > 0) S.movs.push({ id: uid(), tipo: 'gasto', fecha: E.add(fc, 1), monto: E.r2(msm * msn), metodo: id, msi: msn, cat: 'Otros', sub: '', concepto: 'Meses sin intereses que ya tenías', inicial: true, noSaldo: true, creado: Date.now() });
  }
  function wzRead(strict) {
    const p = pasos()[WZ], c = id => E.cuenta(S, id);
    if (p === 'ingresos') {
      if (strict && (!filled('w_q1') || !filled('w_q2'))) throw new Error('Escribe cuánto te depositan en cada quincena.');
      S.perfil.nombre = v('w_nom') || S.perfil.nombre; S.ingresos.q1 = num(v('w_q1')); S.ingresos.q2 = num(v('w_q2')); S.presupuesto.gastosMes = num(v('w_pg'));
    }
    if (p.startsWith('tc:')) wzReadTarjeta(p.slice(3), strict);
    if (p === 'deudas') {
      Object.assign(c('prestamo'), { monto: num(v('w_pr_m')), pagos: Math.round(num(v('w_pr_n'))), desde: v('w_pr_d') || c('prestamo').desde, dia: Math.round(num(v('w_pr_dia'))) || 1 });
      if (strict && c('prestamo').monto > 0 && !c('prestamo').pagos) throw new Error('Préstamo: ¿cuántos pagos te faltan?');
      Object.assign(c('moto'), { saldo: num(v('w_mo_s')), hasta: v('w_mo_h') || c('moto').hasta, desde: v('w_mo_d') || c('moto').desde, dia: Math.round(num(v('w_mo_dia'))) || 28 });
      if (strict && c('moto').saldo > 0 && c('moto').hasta < c('moto').desde) throw new Error('Moto: el mes para liquidarla debe ser después del primer abono.');
      Object.assign(c('pension'), { monto: num(v('w_pe_m')), desde: v('w_pe_d') || c('pension').desde });
      Object.assign(c('telcel'), { monto: num(v('w_te_m')), desde: v('w_te_d') || c('telcel').desde });
      Object.assign(c('luz'), { monto: num(v('w_lu_m')), desde: v('w_lu_d') || c('luz').desde });
    }
    if (p === 'recurrentes' && strict && v('wr_n') && num(v('wr_m')) > 0) wzAddRec(true);
  }
  function wzErr(e) { $('#wErr').innerHTML = `<div class="err">${esc(e.message || e)}</div>`; $('#wErr').scrollIntoView({ block: 'center' }); }
  function wzNext() {
    try { wzRead(true); } catch (e) { return wzErr(e); }
    persist();
    if (WZ < pasos().length - 1) { WZ++; render(); window.scrollTo(0, 0); return; }
    S.listo = true; WZ = 0; VIEW = 'inicio'; SUB = null; save('Listo. Este es tu reparto.');
  }
  function wzPrev() { try { wzRead(false); } catch (e) { } WZ = Math.max(0, WZ - 1); render(); window.scrollTo(0, 0); }
  function wzRefresh() { try { wzRead(false); } catch (e) { } const y = window.scrollY; render(); window.scrollTo(0, y); }
  function wzAddRec(silent) {
    const o = { id: uid(), nombre: v('wr_n'), monto: E.r2(num(v('wr_m'))), dia: Math.min(31, Math.max(1, Math.round(num(v('wr_d'))) || 1)), cuenta: v('wr_t'), cada: +v('wr_k'), mes: +v('wr_mes'), activo: true, desde: hoy() };
    if (!o.nombre || !(o.monto > 0)) { if (!silent) wzErr(new Error('Pon el nombre y el monto del cargo.')); return; }
    S.recurrentes.push(o); persist(); if (!silent) { wzRefresh(); toast(o.nombre + ' agregado'); }
  }
  function wzDelRec(id) { S.recurrentes = S.recurrentes.filter(r => r.id !== id); persist(); wzRefresh(); }
  function rehacer() { if (!confirmar('Vas a repetir la configuración inicial con tus datos actuales. ¿Continuar?')) return; S.listo = false; WZ = 0; persist(); render(); window.scrollTo(0, 0); }

  /* ================= HOJAS (formularios) ================= */
  function openSheet(html) { $('#sheetBody').innerHTML = html; $('#veil').style.display = 'block'; requestAnimationFrame(() => $('#sheet').classList.add('on')); }
  function closeSheet() { $('#sheet').classList.remove('on'); $('#veil').style.display = 'none'; }
  function sheetErr(m) { const e = $('#shErr'); if (e) e.innerHTML = `<div class="err">${esc(m)}</div>`; }
  const segH = (id, opts, cur) => `<div class="seg" id="${id}">${opts.map(([val, l]) => `<button data-v="${val}" class="${val === cur ? 'on' : ''}" onclick="App.segPick('${id}','${val}')">${l}</button>`).join('')}</div>`;
  let MV = {};
  function segPick(id, val) {
    document.querySelectorAll('#' + id + ' button').forEach(b => b.classList.toggle('on', b.dataset.v === val));
    if (id === 'mvTipo') { mvRead(); MV.tipo = val; sheetMovBody(); }
    if (id === 'mvMet') { mvRead(); MV.metodo = val; sheetMovBody(); }
    if (id === 'mvCompra') { mvRead(); MV.msi = val === 'msi' ? (MV.msi > 1 ? MV.msi : 3) : 1; sheetMovBody(); }
    if (id === 'pgModo') { PG.modo = val; sheetPagarBody(); }
  }

  /* --- movimiento --- */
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
    let h = `<h2>${MV._edit ? 'Editar' : 'Agregar'}</h2>`;
    if (MV.inicial) h += '<div class="hint">Este registro se creó en la configuración inicial. Para cambiarlo, usa Menú → Volver a capturar todo.</div>';
    if (!MV._edit || MV.tipo !== 'pago' || !MV.clave) h += segH('mvTipo', [['gasto', 'Gasto'], ['ingreso', 'Ingreso'], ['pago', 'Abono'], ['ahorro', 'Ahorro']].concat(t === 'retiro' ? [['retiro', 'Retiro']] : []), t);
    h += `<label>Monto</label><input id="mvMonto" class="big" inputmode="decimal" placeholder="$0" value="${MV.monto || ''}">`;
    if (t === 'gasto') {
      h += `<label>¿Cómo pagaste?</label><div class="chips"><button class="${MV.metodo === 'efectivo' ? 'on' : ''}" onclick="App.segPickTc('efectivo')">Efectivo</button><button class="${MV.metodo === 'debito' ? 'on' : ''}" onclick="App.segPickTc('debito')">Débito</button>${tarj.map(c => `<button class="${MV.metodo === c.id ? 'on' : ''}" onclick="App.segPickTc('${c.id}')">💳 ${esc(c.nombre)}</button>`).join('')}</div>`;
      if (E.esTarjeta(S, MV.metodo)) {
        h += segH('mvCompra', [['contado', 'De contado'], ['msi', 'A meses']], +MV.msi > 1 ? 'msi' : 'contado');
        if (+MV.msi > 1) h += `<label>¿A cuántos meses?</label><select id="mvMsi">${[3, 6, 9, 12, 18, 24].map(n => `<option ${+MV.msi === n ? 'selected' : ''}>${n}</option>`).join('')}</select>${MV.monto ? `<div class="hint">${MV.msi} pagos de ${M2(MV.monto / MV.msi)}.</div>` : ''}`;
        const card = E.cuenta(S, MV.metodo); h += `<div class="hint">Se suma al pago de ${esc(card.nombre)} del corte que le toca (corta el día ${card.corte}).</div>`;
      }
      h += `<label>Categoría</label><div class="chips">${Object.keys(E.GASTO_CATS).map(c => `<button class="${MV.cat === c ? 'on' : ''}" onclick="App.pickCat('${c}')">${c}</button>`).join('')}</div>`;
      if (MV.cat && E.GASTO_CATS[MV.cat]) h += `<label>Subcategoría</label><select id="mvSub"><option value="">—</option>${E.GASTO_CATS[MV.cat].map(s => `<option ${MV.sub === s ? 'selected' : ''}>${s}</option>`).join('')}</select>`;
    }
    if (t === 'ingreso') {
      const qs = P.qs.filter(q => q.fecha <= E.add(hoy(), 16) && q.fecha >= E.add(hoy(), -40));
      h += `<label>¿Qué es?</label><select id="mvQ"><option value="">Ingreso extra (bono, venta, aguinaldo…)</option>${qs.map(q => `<option value="${q.key}" ${MV.quincena === q.key ? 'selected' : ''}>Depósito de mi ${q.nombre}</option>`).join('')}</select>`;
    }
    if (t === 'pago') {
      const ab = S.cuentas.filter(c => c.tipo === 'tarjeta' || c.tipo === 'meta' || (c.tipo === 'fijo' && c.adelantos !== false && c.deuda));
      if (MV.clave) h += `<div class="hint">${esc(MV.concepto || '')}</div>`;
      else h += `<label>¿A qué deuda?</label><select id="mvCta">${ab.map(c => `<option value="${c.id}" ${MV.cuenta === c.id ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select><div class="hint">Un abono extra. En la moto baja los abonos que siguen; en una tarjeta baja tu saldo.</div>`;
    }
    if (t === 'ahorro' || t === 'retiro') h += `<label>Apartado</label><select id="mvApt">${S.apartados.map(a => `<option ${MV.cuenta === a.nombre ? 'selected' : ''}>${esc(a.nombre)}</option>`).join('')}</select>`;
    h += `<div class="two"><div><label>Fecha</label><input id="mvFecha" type="date" value="${MV.fecha}" max="${E.add(hoy(), 1)}"></div><div><label>Nota</label><input id="mvCon" value="${esc(MV.concepto || '')}" placeholder="${t === 'gasto' ? 'Tacos, gasolina…' : 'opcional'}"></div></div>`;
    h += `<div id="shErr"></div><div class="btns"><button class="btn" onclick="App.saveMov()">Guardar</button>${MV._edit ? '<button class="btn dg" style="flex:0 0 auto" onclick="App.delMov()">Borrar</button>' : ''}</div>`;
    $('#mvBody').innerHTML = h;
  }
  function segPickTc(id) { mvRead(); MV.metodo = id; if (!E.esTarjeta(S, id)) MV.msi = 1; sheetMovBody(); }
  function pickCat(c) { mvRead(); MV.cat = c; MV.sub = ''; sheetMovBody(); }
  function saveMov() {
    mvRead(); const x = MV;
    if (!(x.monto > 0)) return sheetErr('Escribe el monto.');
    if (!x.fecha) return sheetErr('Pon la fecha.');
    if (x.fecha < S.inicio && !x.inicial) return sheetErr('La fecha es anterior al inicio de tu plan (' + E.label(S.inicio) + ').');
    if (x.tipo === 'gasto' && !x.cat) return sheetErr('Elige una categoría.');
    if (x.tipo === 'pago' && !x.clave) { const c = E.cuenta(S, x.cuenta); if (c && c.tipo === 'fijo' && c.adelantos === false) return sheetErr('Este préstamo es de pago fijo: no acepta adelantos.'); }
    if (x.tipo === 'retiro') { const sal = E.sum(S.movs.filter(m => (m.tipo === 'ahorro' || m.tipo === 'retiro') && m.cuenta === x.cuenta && m.id !== x.id), m => m.tipo === 'ahorro' ? m.monto : -m.monto); if (x.monto > sal + 0.01) return sheetErr('En ese apartado solo tienes ' + M2(sal) + '.'); }
    const rec = { id: x.id || uid(), tipo: x.tipo, fecha: x.fecha, monto: E.r2(x.monto), concepto: x.concepto || '', creado: x.creado || Date.now() };
    if (x.inicial) { rec.inicial = true; if (x.noSaldo) rec.noSaldo = true; }
    if (x.tipo === 'gasto') Object.assign(rec, { metodo: x.metodo, msi: E.esTarjeta(S, x.metodo) ? Math.max(1, +x.msi || 1) : 1, cat: x.cat, sub: x.sub || '' });
    if (x.tipo === 'ingreso' && x.quincena) rec.quincena = x.quincena;
    if (x.tipo === 'pago') Object.assign(rec, { cuenta: x.cuenta, clave: x.clave || '', metodo: x.metodo || 'debito' });
    if (x.tipo === 'ahorro' || x.tipo === 'retiro') rec.cuenta = x.cuenta || (S.apartados[0] || {}).nombre || 'Ahorro';
    const i = S.movs.findIndex(m => m.id === rec.id); if (i >= 0) S.movs[i] = rec; else S.movs.push(rec);
    closeSheet(); save(x._edit ? 'Cambios guardados' : rec.tipo === 'gasto' ? `Gasto de ${M2(rec.monto)} anotado` : 'Guardado');
  }
  function delMov() { if (!confirmar('¿Borrar este movimiento?')) return; S.movs = S.movs.filter(m => m.id !== MV.id); closeSheet(); save('Movimiento borrado'); }
  const confirmar = t => window.confirm ? window.confirm(t) : true;

  /* --- elegir qué pagar / qué corte capturar --- */
  function sheetElegirPago() {
    const L = P.obligaciones.filter(o => o.estado !== 'pagado' && !o.auto && o.pagarEl <= E.add(hoy(), 45)).slice(0, 14);
    openSheet(`<h2>¿Qué vas a pagar?</h2><p class="lead">Puedes pagar completo o solo una parte.</p><div class="list" style="padding:0 4px">${L.map(obRow).join('') || '<div class="empty">No tienes pagos pendientes.</div>'}</div><button class="btn gh bk" style="margin-top:12px" onclick="App.closeSheet();App.sheetMov({tipo:'pago'})">Abono extra a una deuda</button>`);
  }
  function sheetElegirCorte() {
    openSheet(`<h2>¿De qué tarjeta?</h2><p class="lead">Captura el corte con los datos de tu app bancaria.</p>${E.tarjetas(S).map(c => `<button class="btn gh bk" style="margin-top:10px;justify-content:flex-start;display:flex;align-items:center;gap:12px" onclick="App.closeSheet();App.sheetCorte('${c.id}')"><span style="width:14px;height:14px;border-radius:4px;background:${c.color}"></span>${esc(c.nombre)}</button>`).join('')}`);
  }

  /* --- pagar (total o parcial) --- */
  let PG = {};
  function sheetPagar(clave) {
    const o = P.obligaciones.find(x => x.clave === clave); if (!o) return;
    PG = { clave, modo: 'total' }; openSheet('<div id="pgBody"></div>'); sheetPagarBody();
  }
  function sheetPagarBody() {
    const o = P.obligaciones.find(x => x.clave === PG.clave); if (!o) return;
    const ps = S.movs.filter(m => m.tipo === 'pago' && m.clave === PG.clave);
    const q = P.qs.find(x => x.key === o.q);
    const cap = o.tipo === 'tarjeta' && o.detalle && o.detalle.cap;
    const minimo = cap && +cap.minimo > 0 ? Math.max(0, E.r2(+cap.minimo - o.pagado)) : 0;
    let h = `<h2>${esc(o.nombre)}</h2><p class="lead">Vence el ${E.label(o.vence)}${o.corte ? ' · cortó el ' + E.label(o.corte) : ''}${q ? ' · toca con tu ' + esc(q.nombre) : ''}${o.estimado ? '<br>Monto estimado con tus compras: captura el corte para usar el del banco.' : ''}</p>
      <div class="kv" style="margin-top:0"><div><span>Total</span><b>${M2(o.monto)}</b></div><div><span>${o.estado === 'pagado' ? 'Pagado' : o.pagado > 0 ? 'Falta (llevas ' + M(o.pagado) + ')' : 'Falta'}</span><b class="${o.estado === 'pagado' ? 'pos' : ''}">${M2(o.estado === 'pagado' ? o.pagado : o.falta)}</b></div></div>`;
    if (o.estado !== 'pagado' && !o.auto) {
      h += segH('pgModo', [['total', 'Pago total'], ['parcial', 'Pago parcial']], PG.modo);
      if (PG.modo === 'total') h += `<div class="box"><span class="mu" style="font-size:14px;font-weight:700">Vas a pagar</span><div style="font-size:32px;font-weight:800">${M2(o.falta)}</div></div>`;
      else h += `<label>¿Cuánto pagas ahora?</label><input id="pgM" class="big" inputmode="decimal" placeholder="$0">
        <div class="chips" style="margin-top:10px">${minimo > 0 ? `<button onclick="App.pgSet(${minimo})">Mínimo ${M(minimo)}</button>` : ''}<button onclick="App.pgSet(${E.r2(o.falta / 2)})">La mitad ${M(o.falta / 2)}</button></div>
        <div class="hint">Lo que falte sigue pendiente en esta misma fecha.${o.tipo === 'tarjeta' ? ' Pagar menos que el pago para no generar intereses genera intereses en tu tarjeta.' : ''}</div>`;
      h += `<div class="two"><div><label>Fecha</label><input id="pgF" type="date" value="${hoy()}"></div><div><label>Desde</label><select id="pgMet"><option value="debito">Débito</option><option value="efectivo">Efectivo</option></select></div></div>
        <div id="shErr"></div><button class="btn bk" style="margin-top:16px" onclick="App.savePago()">${PG.modo === 'total' ? 'Marcar como pagado' : 'Registrar pago parcial'}</button>`;
    }
    if (o.auto) h += '<div class="hint">Se cobra solo; no hace falta marcarlo.</div>';
    if (ps.length) h += `<label>Pagos registrados</label><div class="list" style="padding:0 12px">${ps.map(p => `<div class="it"><div class="tx"><b>${M2(p.monto)}</b><span>${E.labelL(p.fecha)}</span></div><button class="btn dg sm" onclick="App.delPago('${p.id}')">Deshacer</button></div>`).join('')}</div>`;
    if (o.tipo === 'tarjeta') h += `<button class="btn gh bk" style="margin-top:12px" onclick="App.closeSheet();App.sheetCorte('${o.cuenta}','${o.corte}')">Capturar o corregir el corte</button>`;
    $('#pgBody').innerHTML = h;
  }
  function pgSet(n) { $('#pgM').value = n; }
  function savePago() {
    const o = P.obligaciones.find(x => x.clave === PG.clave), f = v('pgF') || hoy();
    const m = PG.modo === 'total' ? o.falta : num(v('pgM'));
    if (!(m > 0)) return sheetErr('Escribe cuánto pagas.');
    if (PG.modo === 'parcial' && m > o.falta + 0.009) return sheetErr('Es más de lo que falta (' + M2(o.falta) + '). Usa "Pago total".');
    if (f < S.inicio) return sheetErr('La fecha es anterior al inicio de tu plan.');
    S.movs.push({ id: uid(), tipo: 'pago', fecha: f, monto: E.r2(m), clave: o.clave, cuenta: o.cuenta, concepto: o.nombre + ' · vence ' + E.label(o.vence), metodo: v('pgMet'), creado: Date.now() });
    closeSheet(); save(m + 0.009 >= o.falta ? o.nombre + ' pagado' : 'Pago parcial registrado · faltan ' + M2(o.falta - m));
  }
  function delPago(id) { if (!confirmar('¿Deshacer este pago? Vuelve a quedar pendiente.')) return; S.movs = S.movs.filter(m => m.id !== id); closeSheet(); save('Pago deshecho'); }

  /* --- capturar corte --- */
  function sheetCorte(id, corteISO) {
    const c = E.cuenta(S, id); let k = null, sg;
    if (corteISO) { k = S.cortes.find(x => x.cuenta === id && Math.abs(E.diff(x.corte, corteISO)) <= 12); const e = E.estados(S, c).find(x => x.corte === corteISO); sg = e ? { corte: e.corte, limite: e.limite, calc: e.calc } : E.corteSugerido(S, id, hoy()); }
    else { sg = E.corteSugerido(S, id, hoy()); k = sg.cap; }
    const val = (f, d) => k && k[f] != null && k[f] !== '' ? k[f] : d;
    openSheet(`<h2>Corte de ${esc(c.nombre)}</h2><p class="lead">Copia los datos de tu app bancaria. El plan usará estos montos y fechas.</p>
      <div class="two"><div><label>Fecha de corte</label><input id="ctC" type="date" value="${val('corte', sg.corte)}"></div><div><label>Fecha límite</label><input id="ctL" type="date" value="${val('limite', sg.limite)}"></div></div>
      <label>Saldo al corte <em>*</em></label><input id="ctS" class="big" inputmode="decimal" placeholder="$0" value="${val('saldo', '')}">
      <label>Pago para no generar intereses <em>*</em></label><input id="ctP" inputmode="decimal" placeholder="$0" value="${val('pago', '')}">
      ${sg.calc > 0 ? `<div class="hint">En la app llevas ${M2(sg.calc)} en compras para este corte.</div>` : ''}
      <label>Pago mínimo <em>*</em></label><input id="ctM" inputmode="decimal" placeholder="$0" value="${val('minimo', '')}">
      ${k ? '<div class="hint">Ya capturaste este corte; al guardar se reemplaza.</div>' : ''}
      <div id="shErr"></div><div class="btns"><button class="btn" onclick="App.saveCorte('${id}','${k ? k.id : ''}')">Guardar corte</button>${k ? `<button class="btn dg" style="flex:0 0 auto" onclick="App.delCorte('${k.id}')">Borrar</button>` : ''}</div>`);
  }
  function saveCorte(id, kid) {
    const co = v('ctC'), l = v('ctL');
    if (!co || !l) return sheetErr('Pon la fecha de corte y la fecha límite.');
    if (co >= l) return sheetErr('La fecha de corte debe ser antes de la fecha límite.');
    if (!filled('ctS') || !filled('ctP') || !filled('ctM')) return sheetErr('Escribe el saldo al corte, el pago para no generar intereses y el mínimo (0 si no aplica).');
    const p = num(v('ctP')), sc = num(v('ctS'));
    if (p > sc + 0.01) return sheetErr('El pago para no generar intereses no puede ser mayor que el saldo al corte.');
    const old = S.cortes.find(x => x.id === kid) || {};
    S.cortes = S.cortes.filter(x => x.id !== kid && !(x.cuenta === id && Math.abs(E.diff(x.corte, co)) <= 12));
    S.cortes.push(Object.assign({}, old, { id: kid || uid(), cuenta: id, corte: co, limite: l, pago: E.r2(p), minimo: E.r2(num(v('ctM'))), saldo: E.r2(sc), capturado: hoy(), sinSaldo: false }));
    closeSheet(); save(`Corte guardado · paga ${M2(p)} antes del ${E.label(l)}`);
  }
  function delCorte(kid) { if (!confirmar('¿Borrar este corte? Se vuelve a estimar con tus compras.')) return; S.cortes = S.cortes.filter(x => x.id !== kid); closeSheet(); save('Corte borrado'); }

  /* --- ingreso esperado de una quincena --- */
  function sheetIngresoQ(k) {
    const q = P.quincenas.find(x => x.key === k); if (!q) return;
    const def = k.endsWith('-1') ? S.ingresos.q1 : S.ingresos.q2;
    openSheet(`<h2>${esc(q.nombre)}</h2><p class="lead">Depósito el ${E.labelL(q.fecha)}.</p>
      <label>Lo que esperas recibir</label><input id="iqE" class="big" inputmode="decimal" value="${(S.ingresos.est || {})[k] != null ? S.ingresos.est[k] : ''}" placeholder="${M(def)}">
      <div class="hint">Vacío = tu monto de siempre (${M(def)}).${q.ingresoReal > 0 ? ' Ya registraste el depósito real: ' + M2(q.ingresoReal) + '.' : ''}</div>
      <div class="btns"><button class="btn" onclick="App.saveIngresoQ('${k}')">Guardar</button>${q.fecha <= hoy() && !(q.ingresoReal > 0) ? `<button class="btn gh" onclick="App.closeSheet();App.sheetMov({tipo:'ingreso',quincena:'${k}'})">Registrar depósito</button>` : ''}</div>`);
  }
  function saveIngresoQ(k) { const t = v('iqE'); S.ingresos.est = S.ingresos.est || {}; if (t === '') delete S.ingresos.est[k]; else S.ingresos.est[k] = num(t); closeSheet(); save('Ingreso actualizado'); }

  /* --- cuentas --- */
  function sheetCuenta(id, tipoNuevo) {
    const c = id ? E.cuenta(S, id) : { id: '', tipo: tipoNuevo, nombre: '', monto: 0, dia: 1, cada: 1, desde: E.ymAdd(E.ym(hoy()), 1), pagos: 0, saldo: 0, hasta: E.ymAdd(E.ym(hoy()), 12), limite: 0, corte: 1, pago: 20, color: '#5B6B8C' };
    let h = `<h2>${id ? esc(c.nombre) : 'Nueva'}</h2><label>Nombre</label><input id="cuN" value="${esc(c.nombre)}">`;
    if (c.tipo === 'tarjeta') h += `<label>Límite de crédito</label><input id="cuL" inputmode="decimal" value="${c.limite || ''}"><div class="two"><div><label>Día de corte</label><input id="cuC" inputmode="numeric" value="${c.corte}"></div><div><label>Día límite de pago</label><input id="cuP" inputmode="numeric" value="${c.pago}"></div></div>`;
    if (c.tipo === 'fijo') h += `<div class="two"><div><label>Monto</label><input id="cuM" inputmode="decimal" value="${c.monto || ''}" placeholder="$0"></div><div><label>Día límite</label><input id="cuD" inputmode="numeric" value="${c.dia}"></div></div>
      <div class="two"><div><label>Frecuencia</label><select id="cuK"><option value="1" ${+c.cada === 1 ? 'selected' : ''}>Cada mes</option><option value="2" ${+c.cada === 2 ? 'selected' : ''}>Cada 2 meses</option><option value="12" ${+c.cada === 12 ? 'selected' : ''}>Cada año</option></select></div><div><label>Primer mes</label><input id="cuF" type="month" value="${c.desde}"></div></div>
      <label>Número de pagos (0 = sin fin)</label><input id="cuN2" inputmode="numeric" value="${c.pagos || 0}"><div class="hint">Día 31 = último día del mes.${c.id === 'prestamo' ? ' Pago fijo: no acepta adelantos.' : ''}</div>`;
    if (c.tipo === 'meta') h += `<label>Lo que debes</label><input id="cuS" inputmode="decimal" value="${c.saldo || ''}" placeholder="$0"><div class="two"><div><label>Primer abono</label><input id="cuF" type="month" value="${c.desde}"></div><div><label>Liquidar en</label><input id="cuH" type="month" value="${c.hasta}"></div></div><label>Día del abono</label><input id="cuD" inputmode="numeric" value="${c.dia}">`;
    h += `<div id="shErr"></div><div class="btns"><button class="btn" onclick="App.saveCuenta('${id || ''}','${c.tipo}')">Guardar</button>${id && !CARDS0.includes(id) ? `<button class="btn dg" style="flex:0 0 auto" onclick="App.delCuenta('${id}')">Borrar</button>` : ''}</div>`;
    openSheet(h);
  }
  function saveCuenta(id, tipo) {
    const nombre = v('cuN'); if (!nombre) return sheetErr('Ponle nombre.');
    let c = id ? E.cuenta(S, id) : null;
    if (tipo === 'meta' && v('cuH') < v('cuF')) return sheetErr('El mes para liquidar debe ser después del primer abono.');
    if (!c) { c = { id: 'c' + uid(), tipo, color: ['#5B6B8C', '#7A4E9C', '#2E7D8C', '#9C5A2E'][S.cuentas.length % 4] }; S.cuentas.push(c); }
    c.nombre = nombre;
    if (tipo === 'tarjeta') Object.assign(c, { corte: Math.round(num(v('cuC'))) || 1, pago: Math.round(num(v('cuP'))) || 1, limite: num(v('cuL')) });
    if (tipo === 'fijo') Object.assign(c, { monto: num(v('cuM')), dia: Math.round(num(v('cuD'))) || 1, cada: +v('cuK') || 1, desde: v('cuF') || c.desde, pagos: Math.round(num(v('cuN2'))) });
    if (tipo === 'meta') Object.assign(c, { saldo: num(v('cuS')), desde: v('cuF'), hasta: v('cuH'), dia: Math.round(num(v('cuD'))) || 28 });
    closeSheet(); save('Guardado · plan recalculado');
  }
  function delCuenta(id) { if (S.movs.some(m => m.cuenta === id || m.metodo === id)) return sheetErr('Tiene movimientos: pon su monto en 0 en lugar de borrarla.'); S.cuentas = S.cuentas.filter(c => c.id !== id); closeSheet(); save('Borrada'); }

  /* --- cargos recurrentes --- */
  function sheetRec(rid, card) {
    const r = rid ? S.recurrentes.find(x => x.id === rid) : { nombre: '', cuenta: card || (E.tarjetas(S)[0] || {}).id, monto: '', dia: 1, cada: 1, mes: 1, activo: true };
    openSheet(`<h2>${rid ? 'Cargo recurrente' : 'Nuevo cargo recurrente'}</h2>
      <label>Nombre</label><input id="rcN" value="${esc(r.nombre)}" placeholder="Netflix, gimnasio…"><div class="two"><div><label>Monto</label><input id="rcM" inputmode="decimal" value="${r.monto}"></div><div><label>Día del cargo</label><input id="rcD" inputmode="numeric" value="${r.dia}"></div></div>
      <label>¿Con qué se paga?</label><select id="rcT">${E.tarjetas(S).map(c => `<option value="${c.id}" ${r.cuenta === c.id ? 'selected' : ''}>💳 ${esc(c.nombre)}</option>`).join('')}<option value="debito" ${r.cuenta === 'debito' ? 'selected' : ''}>Débito (cuenta de nómina)</option></select>
      <div class="two"><div><label>Frecuencia</label><select id="rcK"><option value="1">Cada mes</option><option value="12" ${+r.cada === 12 ? 'selected' : ''}>Cada año</option></select></div><div><label>Mes (si es anual)</label><select id="rcMes">${E.MESL.map((m, i) => `<option value="${i + 1}" ${+r.mes === i + 1 ? 'selected' : ''}>${m}</option>`).join('')}</select></div></div>
      <label>Estado</label><select id="rcA"><option value="1">Activo</option><option value="0" ${r.activo === false ? 'selected' : ''}>Pausado</option></select>
      <div id="shErr"></div><div class="btns"><button class="btn" onclick="App.saveRec('${rid || ''}')">Guardar</button>${rid ? `<button class="btn dg" style="flex:0 0 auto" onclick="App.delRec('${rid}')">Borrar</button>` : ''}</div>`);
  }
  function saveRec(rid) {
    const o = { id: rid || uid(), nombre: v('rcN'), monto: num(v('rcM')), dia: Math.min(31, Math.max(1, Math.round(num(v('rcD'))) || 1)), cuenta: v('rcT'), cada: +v('rcK'), mes: +v('rcMes'), activo: v('rcA') === '1', desde: hoy() };
    if (!o.nombre || !(o.monto > 0)) return sheetErr('Pon nombre y monto.');
    const old = S.recurrentes.find(x => x.id === rid); if (old) o.desde = old.desde || hoy();
    S.recurrentes = S.recurrentes.filter(x => x.id !== rid).concat([o]); closeSheet(); save('Cargo recurrente guardado');
  }
  function delRec(rid) { S.recurrentes = S.recurrentes.filter(x => x.id !== rid); closeSheet(); save('Cargo borrado'); }

  /* --- ahorro --- */
  function sheetApartado() { openSheet(`<h2>Nuevo apartado</h2><label>Nombre</label><input id="apN" placeholder="Navidad, mantenimiento moto…"><label>Meta (opcional)</label><input id="apM" inputmode="decimal"><div id="shErr"></div><button class="btn bk" style="margin-top:16px" onclick="App.saveApartado()">Guardar</button>`); }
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
    try { const r = await nat('sync', 'ping', JSON.stringify({ url, token: tok })); syncErr = ''; await push(); $('#gRes').innerHTML = `<div class="ok">Conectado a "${esc(r.hoja || 'tu hoja')}".</div>${syncErr ? `<div class="err">${esc(syncErr)}</div>` : ''}`; $('#gTok').value = tok; }
    catch (e) { syncErr = e.message; $('#gRes').innerHTML = `<div class="err">${esc(e.message)}</div>`; }
    syncUi();
  }
  async function restaurar() {
    const url = v('gUrl'), tok = v('gTok');
    if (!url || !tok) { $('#gRes').innerHTML = '<div class="err">Escribe la dirección y la clave de tu otro teléfono.</div>'; return; }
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
  const VIEWS = { inicio: vInicio, pagos: vPagos, tarjetas: vTarjetas, mas: vMas };
  document.addEventListener('DOMContentLoaded', init);
  return { go, sub, back, sheetMov, sheetPagar, sheetCorte, sheetCuenta, sheetIngresoQ, sheetRec, sheetApartado, sheetElegirPago, sheetElegirCorte, segPick, segPickTc, pickCat, saveMov, delMov,
    savePago, delPago, pgSet, saveCorte, delCorte, saveIngresoQ, saveCuenta, delCuenta, saveRec, delRec, saveApartado, delApartado, sinGastos, revisionHecha, saveIngresos, saveAvisos,
    permisos, probarAviso, conectar, restaurar, reset, rehacer, verPag, wzNext, wzPrev, wzRefresh, wzAddRec, wzDelRec, closeSheet, syncTap, get S() { return S; }, get P() { return P; } };
})();
