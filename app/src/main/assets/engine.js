/* Mis Finanzas · motor de cálculo (sin interfaz). Todo se calcula desde el estado guardado:
   quincenas, pagos de cada cuenta, cortes de tarjetas, a qué quincena toca cada pago y lo que te queda libre. */
(function (root) {
  'use strict';
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const MESL = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const DIA = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

  /* ---------- fechas como texto 'AAAA-MM-DD' (en UTC para que no haya brincos de hora) ---------- */
  const D = s => new Date(s + 'T00:00:00Z');
  const iso = d => d.toISOString().slice(0, 10);
  const add = (s, n) => { const d = D(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
  const diff = (a, b) => Math.round((D(a) - D(b)) / 864e5);           // a − b en días
  const ym = s => s.slice(0, 7);
  const ymAdd = (m, n) => { let y = +m.slice(0, 4), mo = +m.slice(5, 7) - 1 + n; y += Math.floor(mo / 12); mo = ((mo % 12) + 12) % 12; return y + '-' + String(mo + 1).padStart(2, '0'); };
  const ymDiff = (a, b) => (+a.slice(0, 4) - +b.slice(0, 4)) * 12 + (+a.slice(5, 7) - +b.slice(5, 7));
  const lastDay = m => { const y = +m.slice(0, 4), mo = +m.slice(5, 7); return new Date(Date.UTC(y, mo, 0)).getUTCDate(); };
  const dayIn = (m, d) => m + '-' + String(Math.min(Math.max(1, d), lastDay(m))).padStart(2, '0');
  const wd = s => D(s).getUTCDay();
  const label = s => s ? (+s.slice(8, 10)) + '-' + MES[+s.slice(5, 7) - 1] : '';
  const labelL = s => s ? DIA[wd(s)] + ' ' + (+s.slice(8, 10)) + ' ' + MES[+s.slice(5, 7) - 1] : '';
  const voz = s => (+s.slice(8, 10)) + ' de ' + MESL[+s.slice(5, 7) - 1];
  const todayISO = () => { const t = new Date(); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };
  const r2 = n => Math.round((+n || 0) * 100) / 100;
  const sum = (a, f) => r2(a.reduce((t, x) => t + (+f(x) || 0), 0));
  const money = n => (n < 0 ? '−' : '') + '$' + Math.abs(Math.round(n)).toLocaleString('en-US');
  const money2 = n => (n < 0 ? '−' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  /* ---------- catálogos ---------- */
  const GASTO_CATS = {
    'Alimentación': ['Súper / despensa', 'Mercado', 'Comida fuera', 'Antojos', 'Cafetería'],
    'Transporte': ['Gasolina', 'Transporte público', 'Uber / Didi / taxi', 'Casetas', 'Estacionamiento', 'Mantenimiento moto', 'Seguro moto'],
    'Servicios': ['Recarga celular', 'Internet', 'Agua', 'Gas', 'TV / streaming', 'Otro servicio'],
    'Hogar': ['Renta', 'Reparaciones', 'Artículos del hogar', 'Limpieza'],
    'Salud': ['Medicinas', 'Consulta', 'Dentista', 'Estudios'],
    'Hijos': ['Escuela', 'Útiles', 'Ropa', 'Actividades', 'Salud'],
    'Personal': ['Ropa y calzado', 'Cuidado personal', 'Gimnasio', 'Corte de cabello'],
    'Entretenimiento': ['Salidas', 'Cine / eventos', 'Viajes', 'Hobbies'],
    'Impuestos': ['Predial', 'Tenencia / refrendo', 'Verificación', 'Licencia / placas', 'SAT'],
    'Educación': ['Cursos', 'Libros', 'Material'],
    'Mascotas': ['Alimento', 'Veterinario', 'Accesorios'],
    'Regalos': ['Regalos', 'Donativos'],
    'Otros': ['Comisiones', 'Otro']
  };

  /* Estado inicial: el catálogo de tus cuentas con sus fechas, todo en ceros. */
  function nuevoEstado(hoy) {
    hoy = hoy || todayISO(); const m = ym(hoy), m1 = ymAdd(m, 1);
    return {
      v: 1, creado: hoy, inicio: hoy, editado: 0, listo: false,
      perfil: { nombre: 'Asbai', meta: 'Pagar todo sin generar intereses y liquidar la moto' },
      ingresos: { q1: 0, q2: 0, diaQ1: 14, finQ2: 1, est: {} },
      presupuesto: { gastosMes: 0, ahorroMes: 0 },
      ajustes: { anticipacion: 1, horaGastos: 21, modoGastos: 'si-no', horaPagos: 9, avisos: true },
      cuentas: [
        { id: 'bancomer', tipo: 'tarjeta', nombre: 'Bancomer', limite: 18300, corte: 24, pago: 14, color: '#1464A5' },
        { id: 'oro', tipo: 'tarjeta', nombre: 'Santander Oro', limite: 38000, corte: 9, pago: 30, color: '#A8842C' },
        { id: 'free', tipo: 'tarjeta', nombre: 'Santander Free', limite: 61000, corte: 2, pago: 26, color: '#D01F25' },
        { id: 'mp', tipo: 'tarjeta', nombre: 'Mercado Pago', limite: 42700, corte: 21, pago: 3, color: '#00A3E0' },
        { id: 'prestamo', tipo: 'fijo', nombre: 'Préstamo Mercado Pago', monto: 0, dia: 1, cada: 1, desde: m1, pagos: 0, deuda: true, adelantos: false },
        { id: 'moto', tipo: 'meta', nombre: 'Moto BMW', saldo: 0, desde: m1, hasta: '2028-11', dia: 28 },
        { id: 'pension', tipo: 'fijo', nombre: 'Pensión alimenticia', monto: 0, dia: 31, cada: 1, desde: m, pagos: 0, parcial: true },
        { id: 'telcel', tipo: 'fijo', nombre: 'Telcel', monto: 0, dia: 1, cada: 1, desde: m1, pagos: 0 },
        { id: 'luz', tipo: 'fijo', nombre: 'Luz (bimestral)', monto: 0, dia: 15, cada: 2, desde: m1, pagos: 0 }
      ],
      cortes: [], movs: [], recurrentes: [], apartados: [{ nombre: 'Fondo de emergencia', meta: 10000 }],
      marcas: { sinGastos: '', revision: '' }
    };
  }

  const cuenta = (S, id) => S.cuentas.find(c => c.id === id);
  const tarjetas = S => S.cuentas.filter(c => c.tipo === 'tarjeta');
  const esTarjeta = (S, id) => { const c = cuenta(S, id); return !!c && c.tipo === 'tarjeta'; };

  /* ---------- quincenas ---------- */
  function antesDeFinde(s) { const w = wd(s); return w === 6 ? add(s, -1) : w === 0 ? add(s, -2) : s; }
  function payday(S, m, n) {
    const I = S.ingresos;
    return antesDeFinde(n === 1 ? dayIn(m, I.diaQ1 || 14) : dayIn(m, lastDay(m) - (I.finQ2 == null ? 1 : +I.finQ2)));
  }
  function paydays(S, desde, hasta) {
    const out = []; let m = ymAdd(ym(desde), -1);
    while (m <= ym(hasta)) { [1, 2].forEach(n => out.push({ key: m + '-' + n, m, n, fecha: payday(S, m, n) })); m = ymAdd(m, 1); }
    out.sort((a, b) => a.fecha < b.fecha ? -1 : 1);
    out.forEach((q, i) => { q.fin = out[i + 1] ? add(out[i + 1].fecha, -1) : add(q.fecha, 15); q.nombre = (q.n === 1 ? '1ra' : '2da') + ' quincena de ' + MESL[+q.m.slice(5, 7) - 1]; });
    return out;
  }
  function quincenaDe(qs, fecha) { let r = null; qs.forEach(q => { if (q.fecha <= fecha) r = q; }); return r; }

  /* ---------- pagos registrados ---------- */
  function pagadoPor(S) {
    const p = {}; S.movs.forEach(x => { if (x.tipo === 'pago' && x.clave) p[x.clave] = r2((p[x.clave] || 0) + x.monto); }); return p;
  }

  /* ---------- tarjetas: estados de cuenta (corte → fecha límite) ---------- */
  function cortesCalc(c, desdeM, hastaM) {
    const out = []; let m = desdeM;
    while (m <= hastaM) {
      const corte = dayIn(m, c.corte), limite = c.pago > c.corte ? dayIn(m, c.pago) : dayIn(ymAdd(m, 1), c.pago);
      out.push({ corteCalc: corte, limiteCalc: limite }); m = ymAdd(m, 1);
    }
    return out;
  }
  function cargosRecurrentes(S, cardId, desde, hasta) {
    const out = [];
    (S.recurrentes || []).filter(r => r.activo !== false && r.cuenta === cardId && +r.monto > 0).forEach(r => {
      let m = ym(desde);
      while (m <= ym(hasta)) {
        const f = dayIn(m, +r.dia || 1);
        const ok = (+r.cada === 12 ? +f.slice(5, 7) === +(r.mes || 1) : true) && f >= desde && f <= hasta && f >= S.inicio && (!r.desde || f >= r.desde) && (!r.hasta || f <= r.hasta);
        if (ok) out.push({ fecha: f, monto: +r.monto, concepto: r.nombre, recurrente: true, id: 'REC|' + r.id + '|' + f });
        m = ymAdd(m, 1);
      }
    });
    return out;
  }
  /* Todos los estados de cuenta de una tarjeta con su monto (capturado o calculado con tus compras). */
  function estados(S, c, hastaISO) {
    const desdeM = ymAdd(ym(S.inicio), -2), hastaM = ym(hastaISO || add(S.inicio, 400));
    const L = cortesCalc(c, desdeM, hastaM);
    const caps = (S.cortes || []).filter(k => k.cuenta === c.id);
    L.forEach(e => {
      const k = caps.find(x => Math.abs(diff(x.corte, e.corteCalc)) <= 12);
      e.cap = k || null; e.corte = k ? k.corte : e.corteCalc; e.limite = k && k.limite ? k.limite : e.limiteCalc;
      e.clave = 'TC|' + c.id + '|' + e.limiteCalc;
    });
    const compras = S.movs.filter(x => x.tipo === 'gasto' && x.metodo === c.id);
    const rec = cargosRecurrentes(S, c.id, add(S.inicio, -40), L.length ? L[L.length - 1].corte : S.inicio);
    L.forEach((e, i) => { e.desde = i ? add(L[i - 1].corte, 1) : '0000-01-01'; e.contado = []; e.msi = []; e.rec = []; });
    const idx = f => L.findIndex(e => f >= e.desde && f <= e.corte);
    compras.forEach(x => {
      const i0 = idx(x.fecha); if (i0 < 0) return;
      const n = Math.max(1, +x.msi || 1);
      if (n === 1) { L[i0].contado.push(x); return; }
      const parte = Math.floor(x.monto / n * 100) / 100;
      for (let k = 0; k < n && i0 + k < L.length; k++) L[i0 + k].msi.push({ mov: x, k: k + 1, n, monto: k === n - 1 ? r2(x.monto - parte * (n - 1)) : parte });
    });
    rec.forEach(x => { const i = idx(x.fecha); if (i >= 0) L[i].rec.push(x); });
    L.forEach(e => {
      e.calc = r2(sum(e.contado, x => x.monto) + sum(e.msi, x => x.monto) + sum(e.rec, x => x.monto));
      e.monto = e.cap ? r2(+e.cap.pago || 0) : e.calc;
    });
    return L.filter(e => e.limite >= S.inicio || (e.cap && e.cap.inicial && +e.cap.pago > 0 && e.limite >= add(S.inicio, -45)));
  }

  /* ---------- todas las obligaciones (lo que hay que pagar) ---------- */
  function obligaciones(S, hoy, hastaISO) {
    hoy = hoy || todayISO(); const hasta = hastaISO || add(hoy, 400); const pag = pagadoPor(S); const out = [];
    const push = o => { o.pagado = pag[o.clave] || 0; o.falta = r2(Math.max(0, o.monto - o.pagado)); o.estado = o.monto > 0 && o.falta <= 0.009 ? 'pagado' : o.pagado > 0 ? 'parcial' : 'pendiente'; out.push(o); };
    S.cuentas.forEach(c => {
      if (c.tipo === 'tarjeta') {
        estados(S, c, hasta).forEach(e => {
          if (e.limite > hasta) return;
          if (e.monto <= 0 && !(pag[e.clave] > 0)) return;
          push({ clave: e.clave, cuenta: c.id, nombre: c.nombre, tipo: 'tarjeta', vence: e.limite, corte: e.corte, monto: e.monto, estimado: !e.cap, detalle: e });
        });
      } else if (c.tipo === 'fijo') {
        if (!(+c.monto > 0)) return;
        let m = c.desde || ym(S.inicio), n = 0; const cada = Math.max(1, +c.cada || 1);
        while (m <= ym(hasta)) {
          const v = dayIn(m, +c.dia || 1);
          if (v >= S.inicio && v <= hasta) push({ clave: 'F|' + c.id + '|' + m, cuenta: c.id, nombre: c.nombre, tipo: 'fijo', vence: v, monto: r2(+c.monto), parcial: !!c.parcial });
          n++; if (+c.pagos > 0 && n >= +c.pagos) break;
          m = ymAdd(m, cada);
        }
      } else if (c.tipo === 'meta') {
        metaPagos(S, c, hoy, pag).forEach(push);
      }
    });
    (S.recurrentes || []).filter(r => r.activo !== false && !esTarjeta(S, r.cuenta) && +r.monto > 0).forEach(r => {
      let m = ym(S.inicio);
      while (m <= ym(hasta)) {
        const f = dayIn(m, +r.dia || 1);
        const ok = (+r.cada === 12 ? +f.slice(5, 7) === +(r.mes || 1) : true) && f >= S.inicio && f <= hasta && (!r.hasta || f <= r.hasta);
        if (ok) {
          const o = { clave: 'R|' + r.id + '|' + m, cuenta: 'rec:' + r.id, nombre: r.nombre + ' (cargo automático)', tipo: 'rec', vence: f, monto: r2(+r.monto), auto: true };
          push(o); if (o.vence <= hoy && o.estado !== 'pagado') { o.pagado = o.monto; o.falta = 0; o.estado = 'pagado'; }
        }
        m = ymAdd(m, 1);
      }
    });
    out.sort((a, b) => a.vence < b.vence ? -1 : a.vence > b.vence ? 1 : a.nombre < b.nombre ? -1 : 1);
    return out;
  }
  /* Moto (o cualquier deuda con fecha meta): reparte lo que falta entre los meses que quedan; los adelantos bajan los abonos que siguen. */
  function metaPagos(S, c, hoy, pag) {
    if (!(+c.saldo > 0)) return [];
    const cur = ym(hoy), desde = c.desde && c.desde > cur ? c.desde : cur, hasta = c.hasta && c.hasta >= desde ? c.hasta : desde;
    const pagosMeta = S.movs.filter(x => x.tipo === 'pago' && x.cuenta === c.id);
    const antes = sum(pagosMeta.filter(x => ym(x.fecha) < desde && !(x.clave && x.clave.slice(-7) >= desde)), x => x.monto);
    let rest = r2(+c.saldo - antes); const out = [];
    let m = desde; let nLeft = ymDiff(hasta, desde) + 1;
    while (m <= hasta && rest > 0.009) {
      const clave = 'M|' + c.id + '|' + m, ya = (pag[clave] || 0) + sum(pagosMeta.filter(x => !x.clave && ym(x.fecha) === m), x => x.monto);
      let cuota = m === hasta ? rest : Math.ceil(rest / nLeft);
      cuota = Math.max(cuota, Math.min(ya, rest));
      out.push({ clave, cuenta: c.id, nombre: c.nombre, tipo: 'meta', vence: dayIn(m, +c.dia || 28), monto: r2(cuota), abonoLibre: true });
      rest = r2(rest - cuota); nLeft--; m = ymAdd(m, 1);
    }
    return out;
  }

  /* ---------- plan: cada pago en la última quincena que llega antes de que venza (y después del corte) ---------- */
  function plan(S, hoy) {
    hoy = hoy || todayISO();
    const hasta = add(hoy, 400), obs = obligaciones(S, hoy, hasta);
    const qs = paydays(S, add(S.inicio < hoy ? S.inicio : hoy, -20), add(hasta, 40));
    const qHoy = quincenaDe(qs, hoy) || qs[0];
    const ant = Math.max(0, +S.ajustes.anticipacion || 0);
    obs.forEach(o => {
      const lim = add(o.vence, -ant);
      let cand = qs.filter(q => q.fecha <= lim && (!o.corte || q.fecha > o.corte));
      if (!cand.length) cand = qs.filter(q => q.fecha <= lim);
      let q = cand.length ? cand[cand.length - 1] : qs[0];
      o.qOriginal = q.key;
      if (o.estado !== 'pagado' && q.fecha < qHoy.fecha) { q = qHoy; o.rezagado = true; }
      o.q = q.key; o.pagarEl = q.fecha;
      o.vencido = o.estado !== 'pagado' && o.vence < hoy;
      o.dias = diff(o.vence, hoy);
    });
    if (S.ajustes.equilibrar !== false) equilibrar(S, qs, qHoy, obs, hoy);
    const Q = qs.filter(q => q.fecha >= qHoy.fecha).slice(0, 26).map(q => resumenQ(S, q, obs, hoy));
    return { hoy, obligaciones: obs, quincenas: Q, actual: Q[0], qs };
  }
  /* Equilibrio: si una quincena queda más apretada que la anterior, adelanta a la anterior pagos que ya se pueden hacer
     (después del corte, en tarjetas) para que a las dos les quede un libre parecido. Nunca mueve un pago a después de que vence. */
  function equilibrar(S, qs, qHoy, obs, hoy) {
    const fut = qs.filter(q => q.fecha >= qHoy.fecha).slice(0, 26);
    const base = {};
    fut.forEach(q => { const r = resumenQ(S, q, obs, hoy); base[q.key] = r.libre; });
    for (let i = 1; i < fut.length; i++) {
      const a = fut[i - 1], b = fut[i];
      const movibles = obs.filter(o => o.q === b.key && o.estado === 'pendiente' && !o.rezagado && !o.auto && (!o.corte || a.fecha > o.corte) && o.monto > 0)
        .sort((x, y) => y.monto - x.monto);
      for (const o of movibles) {
        const gap = base[a.key] - base[b.key];
        if (gap <= 0 || o.monto >= gap) continue;
        o.q = a.key; o.pagarEl = a.fecha < hoy ? hoy : a.fecha; o.adelantado = true;
        base[a.key] -= o.monto; base[b.key] += o.monto;
      }
    }
  }
  function ingresoEst(S, q) {
    const e = (S.ingresos.est || {})[q.key];
    return +(e != null && e !== '' ? e : (q.n === 1 ? S.ingresos.q1 : S.ingresos.q2)) || 0;
  }
  function resumenQ(S, q, obs, hoy) {
    const enQ = x => x.fecha >= q.fecha && x.fecha <= q.fin;
    const real = sum(S.movs.filter(x => x.tipo === 'ingreso' && x.quincena === q.key), x => x.monto);
    const extras = sum(S.movs.filter(x => x.tipo === 'ingreso' && !x.quincena && enQ(x)), x => x.monto);
    const est = ingresoEst(S, q);
    const pagos = obs.filter(o => o.q === q.key);
    const costo = o => Math.max(o.monto, o.pagado);
    const abonos = S.movs.filter(x => x.tipo === 'pago' && !x.clave && enQ(x));
    const gastosL = S.movs.filter(x => x.tipo === 'gasto' && !esTarjeta(S, x.metodo) && enQ(x));
    const ahorro = sum(S.movs.filter(x => (x.tipo === 'ahorro' || x.tipo === 'retiro') && enQ(x)), x => x.tipo === 'ahorro' ? x.monto : -x.monto);
    const tarjetaQ = sum(S.movs.filter(x => x.tipo === 'gasto' && !x.inicial && esTarjeta(S, x.metodo) && enQ(x)), x => x.monto);
    const ingreso = real > 0 ? real : est;
    const totPagos = r2(sum(pagos, costo) + sum(abonos, x => x.monto));
    const gastos = sum(gastosL, x => x.monto);
    const libre = r2(ingreso + extras - totPagos - gastos - ahorro);
    const actual = q.fecha <= hoy && hoy <= q.fin;
    const diasRest = actual ? diff(q.fin, hoy) + 1 : diff(q.fin, q.fecha) + 1;
    const presQ = r2((+S.presupuesto.gastosMes || 0) / 2);
    return {
      key: q.key, nombre: q.nombre, fecha: q.fecha, fin: q.fin, actual, ingreso, ingresoReal: real, ingresoEst: est, extras,
      pagos, totPagos, porPagar: r2(sum(pagos.filter(o => o.estado !== 'pagado'), o => o.falta)), gastos, ahorro, tarjetaQ, libre,
      diasRest, porDia: diasRest > 0 ? Math.max(0, Math.floor(libre / diasRest)) : 0, presQ
    };
  }

  /* ---------- tarjeta: resumen para su pantalla ---------- */
  function tarjeta(S, id, hoy, P) {
    hoy = hoy || todayISO(); P = P || plan(S, hoy); const c = cuenta(S, id);
    const E = estados(S, c, add(hoy, 400)); const pag = pagadoPor(S);
    const obs = P.obligaciones.filter(o => o.cuenta === id);
    E.forEach(e => { const o = obs.find(x => x.clave === e.clave); e.ob = o || null; e.pagado = pag[e.clave] || 0; });
    const prox = E.find(e => e.corte >= hoy) || null;
    const ultimo = [...E].reverse().find(e => e.corte < hoy) || null;
    const proxPago = obs.find(o => o.estado !== 'pagado') || null;
    const porCapturar = E.filter(e => e.corte < hoy && e.limite >= add(hoy, -3) && !e.cap && !(e.ob && e.ob.estado === 'pagado'));
    const capS = (S.cortes || []).filter(k => k.cuenta === id && k.corte <= hoy && +k.saldo > 0).sort((a, b) => a.corte < b.corte ? -1 : 1).pop();
    const compras = S.movs.filter(x => x.tipo === 'gasto' && x.metodo === id);
    const comprasS = compras.filter(x => !x.noSaldo);
    const pagosT = S.movs.filter(x => x.tipo === 'pago' && x.cuenta === id);
    const rec = cargosRecurrentes(S, id, S.inicio, hoy);
    let saldo;
    if (capS) saldo = r2(+capS.saldo + sum(comprasS.filter(x => x.fecha > capS.corte), x => x.monto) + sum(rec.filter(x => x.fecha > capS.corte), x => x.monto) - sum(pagosT.filter(x => x.fecha > capS.corte), x => x.monto));
    else {
      const capP = (S.cortes || []).filter(k => k.cuenta === id && k.corte <= hoy).sort((a, b) => a.corte < b.corte ? -1 : 1).pop();
      const base = capP ? +capP.pago || 0 : 0, desde = capP ? capP.corte : '0000';
      saldo = r2(base + sum(comprasS.filter(x => x.fecha > desde), x => x.monto) + sum(rec.filter(x => x.fecha > desde), x => x.monto) - sum(pagosT.filter(x => x.fecha > desde), x => x.monto));
    }
    saldo = Math.max(0, saldo);
    const msiAct = compras.filter(x => +x.msi > 1).map(x => {
      const partes = E.flatMap(e => e.msi.filter(p => p.mov.id === x.id).map(p => ({ limite: e.limite, monto: p.monto, k: p.k, pagada: e.ob ? e.ob.estado === 'pagado' : e.limite < hoy })));
      const faltan = partes.filter(p => !p.pagada);
      return { mov: x, n: +x.msi, mensual: partes[0] ? partes[0].monto : r2(x.monto / x.msi), faltan: faltan.length, resta: sum(faltan, p => p.monto) };
    }).filter(m => m.faltan > 0);
    const periodo = prox ? comprasS.filter(x => x.fecha >= prox.desde && x.fecha <= prox.corte) : [];
    return { c, estados: E, prox, ultimo, proxPago, porCapturar, saldo, uso: c.limite ? Math.round(saldo / c.limite * 100) : 0, disponible: r2((c.limite || 0) - saldo), msi: msiAct, periodo, rec };
  }

  /* Fechas sugeridas para capturar un corte: el corte más reciente que ya pasó. */
  function corteSugerido(S, id, hoy) {
    hoy = hoy || todayISO(); const c = cuenta(S, id);
    const L = cortesCalc(c, ymAdd(ym(hoy), -2), ymAdd(ym(hoy), 1)).filter(x => x.corteCalc <= hoy);
    const b = L[L.length - 1]; if (!b) return { corte: hoy, limite: add(hoy, 20), calc: 0, cap: null };
    const e = estados(S, c, add(hoy, 60)).find(x => x.clave === 'TC|' + id + '|' + b.limiteCalc);
    return e ? { corte: e.corte, limite: e.limite, calc: e.calc, cap: e.cap } : { corte: b.corteCalc, limite: b.limiteCalc, calc: 0, cap: null };
  }


  /* ---------- registros del día y revisión semanal ---------- */
  const esGasto = x => x.tipo === 'gasto' && !x.inicial;
  function registroDia(S, f) { const g = S.movs.filter(x => esGasto(x) && x.fecha === f); return { n: g.length, total: sum(g, x => x.monto), sinGastos: S.marcas.sinGastos === f }; }
  function revision(S, hoy, n) {
    hoy = hoy || todayISO(); n = n || 14; const dias = [];
    for (let i = 0; i < n; i++) { const f = add(hoy, -i); if (f < S.inicio) break; const g = S.movs.filter(x => x.fecha === f && x.tipo !== 'pago' && !x.inicial); dias.push({ fecha: f, hoy: i === 0, items: g, gastos: g.filter(esGasto).length, total: sum(g.filter(esGasto), x => x.monto), sinGastos: S.marcas.sinGastos === f }); }
    const u = S.marcas.revision; const hace = u ? diff(hoy, u) : null;
    return { dias, vacios: dias.filter(d => !d.gastos && !d.sinGastos).length, total: sum(dias, d => d.total), ultima: u, hace, toca: diff(hoy, S.inicio) >= 6 && (hace === null || hace >= 7) };
  }

  /* ---------- pendientes para Inicio ---------- */
  function pendientes(S, P) {
    const hoy = P.hoy, T = [], A = P.actual;
    P.obligaciones.filter(o => o.vencido && !o.auto).forEach(o => T.push({ k: 'vencido', o, prio: 0 }));
    tarjetas(S).forEach(c => tarjeta(S, c.id, hoy, P).porCapturar.forEach(e => T.push({ k: 'corte', c, e, prio: 1 })));
    const rq = A && A.fecha <= hoy && !(A.ingresoReal > 0);
    if (rq) T.push({ k: 'deposito', q: A, prio: 2 });
    const r = registroDia(S, hoy); if (!r.n && !r.sinGastos) T.push({ k: 'gastos', prio: 3 });
    const rv = revision(S, hoy); if (rv.toca) T.push({ k: 'revision', rv, prio: 4 });
    if (A) A.pagos.filter(o => o.estado !== 'pagado' && !o.vencido && !o.auto).forEach(o => T.push({ k: 'pago', o, prio: 5 }));
    return T.sort((a, b) => a.prio - b.prio);
  }

  /* ---------- avisos del teléfono (próximos 35 días) ---------- */
  function avisos(S, P) {
    const hoy = P.hoy, fin = add(hoy, 35), A = [], aj = S.ajustes, hP = (+aj.horaPagos || 9) * 60;
    if (aj.avisos === false) return [];
    const at = (f, min) => f + 'T' + String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');
    const porDia = {};
    P.obligaciones.filter(o => o.estado !== 'pagado' && o.monto > 0 && !o.auto).forEach(o => {
      if (o.pagarEl >= hoy && o.pagarEl <= fin) (porDia[o.pagarEl] = porDia[o.pagarEl] || []).push(o);
      if (o.vence >= hoy && o.vence <= fin && o.vence !== o.pagarEl) A.push({ id: 'V|' + o.clave, at: at(o.vence, hP + 30), kind: 'vence', titulo: 'Hoy vence ' + o.nombre, texto: money(o.falta) + '. Si ya lo pagaste, márcalo en la app.' });
    });
    Object.keys(porDia).forEach(f => { const L = porDia[f]; A.push({ id: 'P|' + f, at: at(f, hP), kind: 'pagar', titulo: 'Hoy toca pagar ' + money(sum(L, o => o.falta)), texto: L.map(o => o.nombre + ' ' + money(o.falta) + ' (vence ' + label(o.vence) + ')').join(' · ') }); });
    P.qs.filter(q => q.fecha >= hoy && q.fecha <= fin).forEach(q => A.push({ id: 'Q|' + q.key, at: at(q.fecha, 8 * 60), kind: 'quincena', titulo: 'Hoy es quincena', texto: 'Registra tu depósito para repartir tu ' + q.nombre + '.' }));
    tarjetas(S).forEach(c => estados(S, c, add(fin, 40)).filter(e => add(e.corte, 1) >= hoy && add(e.corte, 1) <= fin && !e.cap).forEach(e =>
      A.push({ id: 'C|' + e.clave, at: at(add(e.corte, 1), 10 * 60), kind: 'corte', titulo: 'Cortó tu ' + c.nombre, texto: 'Captura el pago para no generar intereses (vence el ' + label(e.limite) + ').' })));
    for (let i = 0; i <= 35; i++) {
      const f = add(hoy, i);
      if (aj.modoGastos !== 'no') A.push({ id: 'G|' + f, at: at(f, (+aj.horaGastos || 21) * 60), kind: 'gastos', modo: aj.modoGastos || 'si-no', titulo: '¿Ya anotaste tus gastos de hoy?', texto: 'Tarjetas, transferencias y efectivo. Toma un minuto.' });
      if (wd(f) === 0) A.push({ id: 'R|' + f, at: at(f, 19 * 60), kind: 'revision', titulo: 'Revisión semanal (10 min)', texto: 'Compara con las apps de tus tarjetas y agrega lo que falte.' });
    }
    return A.sort((a, b) => a.at < b.at ? -1 : 1);
  }

  /* ---------- para Google Calendar y la hoja ---------- */
  function eventos(S, P) {
    const hoy = P.hoy, fin = add(hoy, 120);
    return P.obligaciones.filter(o => o.estado !== 'pagado' && !o.auto && o.monto > 0 && o.pagarEl <= fin && o.vence >= add(hoy, -1)).map(o => ({
      clave: o.clave, fecha: o.pagarEl < hoy ? hoy : o.pagarEl,
      titulo: 'Pagar ' + (o.tipo === 'tarjeta' ? 'la tarjeta ' : '') + o.nombre + ', ' + Math.round(o.falta) + ' pesos. Vence el ' + voz(o.vence),
      desc: o.nombre + '\nMonto: ' + money2(o.falta) + (o.estimado ? ' (estimado con tus compras; captura el corte para el monto exacto)' : '') + '\nFecha límite: ' + voz(o.vence) + '\nSe paga con tu ' + (P.qs.find(q => q.key === o.q) || {}).nombre + '\n\nMárcalo como pagado en Mis Finanzas.'
    }));
  }

  const E = { MES, MESL, GASTO_CATS, D, iso, add, diff, ym, ymAdd, ymDiff, dayIn, lastDay, label, labelL, voz, todayISO, r2, sum, money, money2,
    nuevoEstado, cuenta, tarjetas, esTarjeta, paydays, payday, quincenaDe, obligaciones, estados, plan, tarjeta, corteSugerido, registroDia, revision, pendientes, avisos, eventos, pagadoPor };
  root.E = E; if (typeof module !== 'undefined') module.exports = E;
})(typeof window !== 'undefined' ? window : globalThis);
