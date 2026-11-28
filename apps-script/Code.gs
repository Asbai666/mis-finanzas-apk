/**
 * Mis Finanzas (APK) · servicio de Google · versión 1
 * Guarda el respaldo de la app en esta hoja y pone tus pagos en Google Calendar (se escuchan en tu Google Nest).
 * Todo el cálculo lo hace la app del teléfono; este servicio solo guarda y escribe en el calendario.
 */
const MARCA = '[Mis Finanzas APK]';
const HOJAS = {
  RES: 'Respaldo (no editar)', CAL: 'Calendario (no editar)',
  MOV: 'Movimientos', PLAN: 'Plan de pagos', QNA: 'Quincenas'
};
const ENCABEZADOS = {
  MOV: ['Fecha', 'Tipo', 'Nota', 'Categoría', 'Subcategoría', 'Cuenta / método', 'Monto', 'Meses sin intereses', 'Quincena'],
  PLAN: ['Pagar el', 'Quincena', 'Concepto', 'Monto', 'Fecha límite', 'Fecha de corte', 'Estado', 'Pagado', 'Nota'],
  QNA: ['Quincena', 'Depósito', 'Ingreso', 'Tipo de ingreso', 'Pagos', 'Gastos', 'Ahorro', 'Libre']
};

function doGet() {
  return ContentService.createTextOutput('Mis Finanzas: servicio activo. Conéctalo desde la app.');
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);
    const req = JSON.parse(e.postData.contents);
    const props = PropertiesService.getScriptProperties();
    const tok = props.getProperty('TOKEN');
    if (!req.token || String(req.token).length < 12) return json_({ ok: false, error: 'Falta la clave de acceso' });
    if (!tok) props.setProperty('TOKEN', req.token);            // el primer teléfono que se conecta queda como dueño
    else if (tok !== req.token) return json_({ ok: false, error: 'La clave de acceso no coincide con la de tu hoja. Usa la misma clave de tu otro teléfono o ejecuta reiniciarClave en Apps Script.' });

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) return json_({ ok: false, error: 'El script no está unido a una hoja: créalo desde la hoja (Extensiones → Apps Script).' });

    switch (req.action) {
      case 'ping': return json_({ ok: true, hoja: ss.getName() });
      case 'push': return json_(push_(ss, req));
      case 'pull': return json_({ ok: true, state: leerRespaldo_(ss) });
      default: return json_({ ok: false, error: 'Acción desconocida: ' + req.action });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (e2) { }
  }
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function hoja_(ss, nombre, enc) {
  let sh = ss.getSheetByName(nombre);
  if (!sh) sh = ss.insertSheet(nombre);
  if (enc) {
    sh.getRange(1, 1, 1, enc.length).setValues([enc]).setFontWeight('bold').setBackground('#16241E').setFontColor('#FFFFFF');
    sh.setFrozenRows(1);
  }
  return sh;
}

function escribirTabla_(ss, nombre, enc, filas) {
  const sh = hoja_(ss, nombre, enc);
  const last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, Math.max(enc.length, sh.getLastColumn())).clearContent();
  if (filas && filas.length) sh.getRange(2, 1, filas.length, enc.length).setValues(filas.map(f => enc.map((_, i) => f[i] == null ? '' : f[i])));
}

/* ---------- respaldo completo (JSON en trozos, porque una celda acepta ~50 mil caracteres) ---------- */
function guardarRespaldo_(ss, state) {
  const sh = hoja_(ss, HOJAS.RES);
  const txt = JSON.stringify(state), N = 45000, partes = [];
  for (let i = 0; i < txt.length; i += N) partes.push([txt.slice(i, i + N)]);
  sh.clearContents();
  sh.getRange(1, 1, 1, 2).setValues([['Respaldo de la app Mis Finanzas. No edites esta hoja.', new Date()]]);
  sh.getRange(2, 1, partes.length, 1).setValues(partes);
}
function leerRespaldo_(ss) {
  const sh = ss.getSheetByName(HOJAS.RES);
  if (!sh || sh.getLastRow() < 2) return null;
  const txt = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(r => r[0]).join('');
  return txt ? JSON.parse(txt) : null;
}

function push_(ss, req) {
  if (!req.state || !req.state.v) throw new Error('Respaldo vacío');
  guardarRespaldo_(ss, req.state);
  const h = req.hojas || {};
  escribirTabla_(ss, HOJAS.MOV, ENCABEZADOS.MOV, h.movimientos || []);
  escribirTabla_(ss, HOJAS.PLAN, ENCABEZADOS.PLAN, h.plan || []);
  escribirTabla_(ss, HOJAS.QNA, ENCABEZADOS.QNA, h.quincenas || []);
  let cal = null;
  try { cal = sincronizarCalendario_(ss, req.eventos || []); } catch (e) { cal = { error: e.message }; }
  return { ok: true, calendario: cal };
}

/* ---------- Google Calendar: un evento el día que te toca pagar, con aviso ---------- */
function sincronizarCalendario_(ss, eventos) {
  const cal = CalendarApp.getDefaultCalendar();
  const sh = hoja_(ss, HOJAS.CAL, ['Clave', 'EventId', 'Huella', 'Fecha']);
  const last = sh.getLastRow();
  const filas = last > 1 ? sh.getRange(2, 1, last - 1, 4).getValues() : [];
  const prev = {}; filas.forEach(r => { if (r[0]) prev[r[0]] = { id: r[1], huella: r[2], fecha: r[3] instanceof Date ? Utilities.formatDate(r[3], Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(r[3]) }; });
  const hoy = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  const quiero = {}; eventos.forEach(ev => quiero[ev.clave] = ev);
  const out = []; let creados = 0, cambiados = 0, borrados = 0;

  Object.keys(prev).forEach(k => {
    if (quiero[k]) return;
    const p = prev[k];
    if (p.fecha >= hoy) { try { const ev = cal.getEventById(p.id); if (ev) { ev.deleteEvent(); borrados++; } } catch (e) { } }
  });
  eventos.forEach(w => {
    const huella = w.fecha + '|' + w.titulo + '|' + w.desc;
    const p = prev[w.clave];
    let ev = null;
    if (p && p.id) { try { ev = cal.getEventById(p.id); } catch (e) { ev = null; } }
    const [y, m, d] = w.fecha.split('-').map(Number);
    const ini = new Date(y, m - 1, d, 9, 0), fin = new Date(y, m - 1, d, 9, 30);
    if (ev && p.huella === huella) { out.push([w.clave, p.id, huella, w.fecha]); return; }
    if (ev) { ev.setTitle(w.titulo); ev.setDescription(w.desc + '\n\n' + MARCA); ev.setTime(ini, fin); cambiados++; }
    else {
      ev = cal.createEvent(w.titulo, ini, fin, { description: w.desc + '\n\n' + MARCA });
      try { ev.removeAllReminders(); ev.addPopupReminder(15); ev.addPopupReminder(24 * 60); } catch (e) { }
      creados++;
    }
    out.push([w.clave, ev.getId(), huella, w.fecha]);
  });
  if (last > 1) sh.getRange(2, 1, last - 1, 4).clearContent();
  if (out.length) sh.getRange(2, 1, out.length, 4).setValues(out);
  return { creados, cambiados, borrados };
}

/* =========== Funciones para ejecutar a mano desde el editor =========== */

/** Ejecútala una vez: Google te pide los permisos (hoja y calendario). */
function autorizar() {
  CalendarApp.getDefaultCalendar().getName();
  SpreadsheetApp.getActiveSpreadsheet().getName();
  Logger.log('Permisos listos. Ahora publica: Implementar → Nueva implementación → Aplicación web.');
}

/** Si cambiaste de teléfono y perdiste la clave: la siguiente conexión queda como la nueva dueña. */
function reiniciarClave() {
  PropertiesService.getScriptProperties().deleteProperty('TOKEN');
  Logger.log('Clave borrada. Conéctate desde la app para guardar una nueva.');
}

/**
 * Borra de tu Google Calendar los eventos futuros que creó la versión anterior (web) de Mis Finanzas,
 * para empezar en ceros. Conserva los de esta app y tus recordatorios "Anotar gastos del día" y "Revisión semanal de gastos".
 */
function limpiarAppAnterior() {
  const desde = new Date(), hasta = new Date(Date.now() + 400 * 864e5);
  const conservar = ['Anotar gastos del día', 'Revisión semanal de gastos'];
  let n = 0;
  CalendarApp.getAllOwnedCalendars().forEach(cal => {
    cal.getEvents(desde, hasta).forEach(ev => {
      const d = ev.getDescription() || '', t = ev.getTitle() || '';
      if (d.indexOf('Mis Finanzas') < 0 || d.indexOf(MARCA) >= 0 || conservar.indexOf(t) >= 0) return;
      try { if (ev.isRecurringEvent()) return; ev.deleteEvent(); n++; } catch (e) { }
      if (n % 40 === 0) Utilities.sleep(1000);
    });
  });
  Logger.log('Eventos de la versión anterior borrados: ' + n);
}
