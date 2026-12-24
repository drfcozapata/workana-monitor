# Workana Monitor

Avisos por Telegram de proyectos nuevos publicados en Workana en:

- Programación y Tecnología
- Diseño y Multimedia
- Redacción y Traducción

## Horario (America/Caracas)

- Cada hora entre las 9:00 y las 19:00: proyectos nuevos desde la ejecución anterior.
- 8:30 a.m.: primer resumen del día con los proyectos publicados entre las 7:00 p.m. de ayer y el momento del despertar/ejecución.
- Si no hay proyectos nuevos, no se envía mensaje.
- Los proyectos publicados entre las 8:30 y las 9:00 a.m. se incluyen en la ejecución de las 9:00.

## Requisitos

- macOS con Google Chrome instalado
- Node.js 26 (probado con 26.13.0)
- Cuenta de Telegram con el bot `@workana_monitor_drf_bot`
- n8n local (`n8n@2.50.19`, incluido en `package.json`)

## Instalación

```bash
npm install
npm install-scripts approve sqlite3 isolated-vm
npm rebuild sqlite3 isolated-vm --foreground-scripts
cp .env.example .env
```

Completar en `.env`:

- `TELEGRAM_BOT_TOKEN`: token entregado por @BotFather.
- `TELEGRAM_CHAT_ID`: chat donde se reciben los avisos.

## Iniciar sesión en Workana (una vez)

```bash
npm run login
```

Se abre Chrome con el perfil `~/.workana-monitor/chrome-profile`. Inicia sesión en Workana; el script detecta automáticamente la sesión y cierra la ventana.

Si Cloudflare bloquea el modo headless, mantén `WORKANA_HEADLESS=false` en `.env` (en este Mac es necesario: el modo visible con el perfil persistente pasa la verificación).

## Sembrar estado inicial

```bash
npm run scan:init
```

Marca los proyectos ya publicados como vistos sin enviar mensajes.

## Pruebas

```bash
npm test                    # unitarias + integración + E2E de configuración
npm run test:unit
npm run test:integration
RUN_TELEGRAM_E2E=1 npm run test:e2e   # verifica token/chat contra Telegram
RUN_LIVE_E2E=1 npm run test:e2e       # scrapea Workana real con la sesión guardada
npm run scan:dry            # escaneo real sin modificar data/
```

Las pruebas de integración usan un servidor HTTP local con fixtures de Workana y Chrome real vía Playwright, sin tocar el sitio real ni el estado de producción.

## Escaneo manual de un rango

Para una ejecución puntual (por ejemplo, el primer análisis desde una hora específica):

```bash
node scripts/scan-workana.js --window=custom --since=2026-12-23T18:00:00-04:00
```

Genera `data/pending.json` y los mensajes en JSON; luego se envían y se confirma con `npm run commit-run`.

## Operación diaria

n8n corre como LaunchAgent (`~/Library/LaunchAgents/com.workana-monitor.n8n.plist`) que carga `.env` (de ahí toma `TELEGRAM_CHAT_ID` para los nodos Telegram) y usa `NODES_EXCLUDE=[]` y `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` (n8n 2.x deshabilita por defecto el nodo Execute Command y el acceso a `$env`), y ejecuta:

- `Workana — Resumen horario` (`0 9-19 * * *`, America/Caracas)
- `Workana — Resumen nocturno` (`30 8 * * *`, America/Caracas; primer resumen del día)
- `Workana — Alerta de error` (se dispara si falla un flujo)

El flujo `Workana — Alerta de error` debe estar **activo** en n8n (n8n 2.x no ejecuta un flujo de error inactivo).

UI local: `http://localhost:5678`

Para revisar el servicio:

```bash
launchctl print gui/$(id -u)/com.workana-monitor.n8n
tail -f logs/n8n.err.log
```

Para despertar la Mac a las 8:30 a.m. y disparar el primer resumen del día (requiere contraseña de administrador):

```bash
sudo pmset repeat wakeorpoweron MTWRFSU 08:30:00
pmset -g sched
```

## Estado y recuperación

- `data/state.json`: proyectos vistos, enviados o ignorados.
- `data/pending.json`: proyectos en espera de confirmación de Telegram.
- Si falla un envío, los proyectos quedan pendientes y se reintentan en la siguiente ejecución.
- Si la sesión de Workana caduca: ejecutar `npm run login` de nuevo.
- Si la Mac está apagada a las 8:30, el resumen se envía cuando se encienda e inicie sesión (y cubre desde las 19:00 del día anterior hasta el momento de la ejecución).
- Los proyectos publicados fuera de la ventana (por ejemplo, destacados viejos) se marcan como ignorados y no se envían.

## Seguridad

- No commitear `.env`, `data/`, `logs/`, `.n8n/` ni el perfil de Chrome.
- El token del bot vive en `.env` y en la credencial cifrada de n8n.
