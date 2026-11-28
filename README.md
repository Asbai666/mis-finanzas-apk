# Mis Finanzas · APK para Android

App para repartir cada quincena entre tus deudas y gastos. Empieza en ceros: tus tarjetas, préstamo, moto, pensión y servicios ya vienen dados de alta con sus fechas, pero sin saldos ni gastos.

- **Inicio:** cuánto te queda libre en la quincena, cuánto puedes gastar por día y qué hacer ahora (pagos, cortes por capturar, depósito, gastos del día, revisión semanal).
- **Pagos:** a qué quincena va cada pago. Cada pago va en la última quincena que llega al menos 1 día antes de que venza y, en tarjetas, después del corte. Si una quincena queda más apretada que la anterior, adelanta pagos para que queden parejas (se puede apagar).
- **Tarjetas:** saldo, uso, próximo corte y próximo pago de cada tarjeta. "Capturar corte" guarda el pago para no generar intereses, el mínimo, el saldo y las fechas del banco. Las compras de contado y a meses sin intereses se suman solas al corte que les toca.
- **Configuración inicial:** por cada tarjeta pide límite, día de corte y de pago, fechas del último corte, saldo al corte, pago para no generar intereses, pago mínimo, lo que ya pagaste, saldo actual y meses sin intereses vigentes. Después, tus cargos recurrentes (streaming, gimnasio, seguros) con la tarjeta o débito con que se pagan.
- **Pagos parciales:** al pagar eliges Pago total o Pago parcial (con atajos para el mínimo o la mitad); lo que falta sigue pendiente.
- **＋:** gasto (efectivo, débito o tarjeta de contado o a meses), ingreso (depósito de quincena o extra), abono a una deuda y ahorro.
- **Avisos del teléfono:** el día que toca pagar, el día que vence, el día después de cada corte, el día de quincena, a las 21:00 si no anotaste gastos y el domingo para la revisión semanal. Los programa el teléfono, así que llegan sin internet.
- **Respaldo en Google (opcional):** copia en tu Google Sheet y tus pagos en Google Calendar con títulos que se escuchan bien en tu Google Nest.

## Instalar la app

1. En el celular abre **github.com/Asbai666/mis-finanzas-apk/releases/latest**.
2. Descarga **MisFinanzas.apk** y ábrelo. Si Android lo pide, permite "Instalar apps de fuentes desconocidas" para tu navegador.
3. Abre Mis Finanzas, permite las notificaciones y sigue la configuración inicial: tus quincenas, cada tarjeta, tus deudas y tus cargos recurrentes.
4. Para que los avisos lleguen a tiempo: Ajustes de Android → Apps → Mis Finanzas → Batería → **Sin restricciones**. Si te pregunta por "Alarmas y recordatorios", permítelo.

Las actualizaciones se instalan encima y conservan tus datos.

## Respaldo en Google (servicio de Apps Script)

1. En Google Sheets crea una hoja nueva llamada **Mis Finanzas APK**.
2. **Extensiones → Apps Script**. Borra lo que trae `Código.gs`, pega todo `apps-script/Code.gs` y guarda.
3. Arriba elige la función **autorizar** y presiona **Ejecutar**. Acepta los permisos (Configuración avanzada → Ir a … → Permitir).
4. **Implementar → Nueva implementación → Aplicación web**. Ejecutar como: **Yo**. Quién tiene acceso: **Cualquier usuario**. Implementar.
5. Copia la URL que termina en `/exec` y pégala en la app: **Menú → Respaldo en Google → Conectar**.

La primera conexión guarda en tu hoja la clave de la app; después solo acepta esa clave. Si cambias de teléfono, escribe la misma URL y clave y toca **Restaurar**. Si la perdiste, ejecuta `reiniciarClave` en Apps Script.

## Para empezar de cero con la versión anterior (web)

La versión web sigue creando eventos mientras tenga sus activadores:

1. Abre el proyecto de Apps Script de la versión anterior → ícono de reloj **Activadores** → borra todos (dailyJob, monthlyJob, notifyJob, gastosJob).
2. En el proyecto **nuevo**, ejecuta una vez **limpiarAppAnterior**: borra de tu calendario los eventos futuros de la versión anterior. Conserva "Anotar gastos del día" y "Revisión semanal de gastos".

## Para desarrollo

- `app/src/main/assets/engine.js`: todo el cálculo (quincenas, cortes, plan, avisos). Se prueba con `node test/eng.js`.
- `app/src/main/assets/app.js` + `index.html`: la interfaz.
- `app/src/main/java/mx/ajm/finanzas/`: WebView, almacenamiento, avisos y conexión con Google.
- Cada push a `main` compila el APK en GitHub Actions y lo publica en Releases.
