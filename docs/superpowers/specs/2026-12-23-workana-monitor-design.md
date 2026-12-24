# Workana Monitor — Diseño

Fecha: 2026-12-23
Estado: aprobado (pendiente de revisión final del spec)

## 1. Objetivo

Avisar por Telegram, cada hora entre las 9:00 a.m. y las 7:00 p.m. (America/Caracas), sobre los proyectos nuevos publicados en Workana en tres áreas:

- Programación y Tecnología
- Diseño y Multimedia
- Redacción y Traducción

A las 8:30 a.m. se envía el primer resumen del día con los proyectos publicados desde las 7:00 p.m. del día anterior hasta el momento del despertar/ejecución.

Cada proyecto debe mostrarse con:

- Nombre del proyecto (con enlace)
- Rango de monto que pagan (o "No especificado")
- Cantidad de propuestas
- Nombre de quien lo publicó (cliente)

## 2. Decisiones confirmadas

| Tema | Decisión |
|------|----------|
| Ubicación | `/Users/drfcozapata/Sites/Automations/workana-monitor` (repo independiente de `aurora`) |
| Zona horaria | `America/Caracas` (UTC-4) |
| Canal | Telegram (bot creado con @BotFather) |
| Filtro | Todos los proyectos nuevos, sin filtrar por número de propuestas ni presupuesto |
| Silencio | Si no hay proyectos nuevos en el período, no se envía ningún mensaje (aplica a resúmenes horarios y al nocturno) |
| Ejecución | Local en la Mac del usuario (MacBook Pro, macOS, Chrome, Node 26, Docker disponible) |
| Orquestador | n8n local instalado como dependencia npm (versión fijada; requiere Node ≥24) |
| Extracción | Script Node + Playwright usando Chrome real con perfil persistente |
| IA en ejecución | No. OpenCode construye y prueba; el resumen es determinista y sin costo de tokens |
| Primera ejecución | Siembra el estado con lo ya publicado sin enviar mensajes |

## 3. Arquitectura

```
┌────────────────────────────── Mac del usuario ──────────────────────────────┐
│                                                                             │
│  launchd ──► n8n local (127.0.0.1:5678)                                     │
│               ├── Workflow "Resumen horario" (cron 0 9-19 * * *)            │
│               ├── Workflow "Resumen nocturno" (cron 30 8 * * *)             │
│               └── Workflow "Alerta de error" (Error Trigger)                │
│                         │                                                    │
│                         ├─ Execute Command: scripts/scan-workana.js          │
│                         │       │                                            │
│                         │       ▼                                            │
│                         │   Playwright + Chrome real (perfil persistente)    │
│                         │   ├── /jobs?category=it-programming               │
│                         │   ├── /jobs?category=design-multimedia            │
│                         │   └── /jobs?category=writing-translation          │
│                         │       │                                            │
│                         │       ▼                                            │
│                         │   data/state.json + data/pending/<runId>.json      │
│                         │                                                    │
│                         ├─ Code node: convierte los mensajes renderizados        │
│                         │  por el script en items para Telegram                  │
│                         ├─ Telegram node: sendMessage (partido si >4096)     │
│                         └─ Execute Command: scripts/commit-run.js <runId>    │
│                                   (marca enviados solo si Telegram respondió)│
└─────────────────────────────────────────────────────────────────────────────┘
```

Componentes:

1. **Playwright + Chrome real**: se usa el canal `chrome` instalado en macOS con un `userDataDir` propio en `~/.workana-monitor/chrome-profile`. El usuario inicia sesión en Workana una sola vez con `npm run login`. El perfil queda fuera del repositorio.
2. **Script de escaneo** (`scripts/scan-workana.js`): navega las 3 categorías, extrae las tarjetas, aplica ventana de tiempo y estado de deduplicación, y devuelve JSON al flujo de n8n.
3. **n8n local**: programa y notifica. Se ejecuta con Node 26 del sistema, sin Docker. Escucha solo en `127.0.0.1`.
4. **Telegram**: bot creado desde la cuenta del usuario con @BotFather. OpenCode puede operar Telegram Web (con inicio de sesión por QR autorizado por el usuario) o guiar la creación en Telegram Desktop. El token y el chat ID se guardan en variables de entorno/credenciales de n8n, nunca en git.
5. **Estado local**: `data/state.json` y `data/pending/` con escritura atómica.

## 4. Extracción de datos

Para cada una de las 3 categorías se abre:

`https://www.workana.com/jobs?category=<slug>`

Slugs y etiquetas de área:

| Slug | Etiqueta |
|------|----------|
| `it-programming` | Programación y Tecnología |
| `design-multimedia` | Diseño y Multimedia |
| `writing-translation` | Redacción y Traducción |

Campos por tarjeta `.project-item`:

| Campo | Fuente |
|-------|--------|
| URL / ID | `a[href*="/job/"]` → href absoluto; ID = slug de la URL |
| Título | `.project-title a` (texto o atributo `title`) |
| Presupuesto | Texto del bloque de presupuesto de la tarjeta; si no hay, "No especificado" |
| Propuestas | `.bids` → número tras "Propuestas:"; "Sin propuestas" → 0 |
| Cliente | `.project-author .user-name` (texto del nombre; se excluyen país/rating/estado) |
| País (opcional) | `.project-author .country` |
| Fecha relativa | `.project-main-details .date` (ej. "Hace 8 minutos", "Hace casi una hora", "Hace 2 horas", "Ayer") |
| Destacado | Clase `project-item-featured` |

Reglas de extracción:

- Las 3 categorías se consultan por separado para etiquetar correctamente el área.
- Se recorren páginas (`&page=N`) hasta encontrar solo proyectos ya notificados o más antiguos que la ventana máxima (12 h nocturnas), con un tope de seguridad de 5 páginas por categoría.
- Los proyectos destacados antiguos que aparecen arriba se descartan por estado/antigüedad.
- El parseo de fecha relativa se hace contra el reloj local (`America/Caracas`) y se guarda tanto el texto original como una estimación `publishedAt`. "Ayer" se aproxima a las 08:00 del día anterior (en Workana aparece para proyectos de más de ~16 h, fuera de la ventana 19:00-08:30); el estado de deduplicación evita cualquier duplicado.

## 5. Estado y ventana de tiempo

`data/state.json`:

```json
{
  "projects": {
    "<slug>": {
      "url": "https://www.workana.com/job/...",
      "title": "...",
      "area": "Programación y Tecnología",
      "budget": "USD 250 - 500",
      "proposals": 65,
      "client": "Dionisio E. A.",
      "country": "España",
      "publishedText": "Hace 8 minutos",
      "firstSeenAt": "2026-12-24T13:00:05.000Z",
      "notifiedAt": "2026-12-24T13:00:10.000Z",
      "runId": "2026-12-24T13-00-hour"
    }
  },
  "meta": {
    "initializedAt": "...",
    "lastRunAt": "..."
  }
}
```

Reglas:

- ID único = slug de la URL del proyecto.
- Un proyecto es candidato si no existe en `state.projects` o existe con `notifiedAt: null`.
- **Resumen horario**: candidatos de todas las áreas. Se envía un mensaje combinado.
- **Resumen matutino (8:30 a.m.)**: candidatos nuevos con fecha de publicación estimada entre las 19:00 del día anterior y el momento de la ejecución (8:30 a.m.). Los proyectos anteriores a las 19:00 que aparezcan como destacados se marcan como ignorados para no enviarlos. Los publicados después de la ejecución quedan pendientes para la siguiente hora (9:00).
- **Ventana manual `custom`** (`--window=custom --since=<ISO>`): para análisis puntuales como el primero; incluye los proyectos nuevos publicados desde `--since` hasta ahora, ignora los anteriores y deja `lastHourlyRunAt` en el momento de la ejecución para que la siguiente hora continúe desde ahí.
- **Sin candidatos**: no se envía mensaje; la ejecución termina exitosa y se registra en logs.
- **Commit**: el flujo llama a `commit-run.js <runId>` solo después de que Telegram confirme el envío. Así, si falla Telegram o n8n, los proyectos siguen pendientes para el siguiente intento.
- Retención: se conservan los últimos 60 días en `state.json`; los más antiguos se podan en cada ejecución.

## 6. Horarios y configuración de la Mac

Cron de n8n (zona `America/Caracas`):

| Workflow | Expresión | Ejecuciones |
|----------|-----------|-------------|
| Horario | `0 9-19 * * *` | 9:00, 10:00, … 19:00 (11 veces/día) |
| Matutino (nocturno) | `30 8 * * *` | 8:30 a.m. |

Consideraciones:

- El resumen matutino cubre desde las 7:00 p.m. del día anterior hasta el momento de la ejecución (8:30 a.m.).
- Los proyectos publicados entre las 8:30 y las 9:00 a.m. entran en la ejecución de las 9:00.
- `pmset repeat wakeorpoweron` a las 8:30 a.m. (requiere `sudo`) para despertar la Mac y disparar el primer resumen del día.
- `launchd` LaunchAgent para iniciar n8n al iniciar sesión y reiniciarlo si cae.
- Si la Mac está apagada a las 8:30, el resumen se envía al encenderla/iniciar sesión, con los proyectos aún no notificados; si se ejecuta más tarde, cubre hasta ese momento.
- El usuario es responsable de mantener la Mac conectada y con sesión iniciada para la ejecución de las 8:30 a.m.

## 7. Formato de los mensajes

Telegram `parse_mode: HTML`, mensajes de hasta 4096 caracteres; si el contenido excede el límite se divide en varios mensajes por área/proyecto sin cortar una entrada.

Ejemplo horario:

```html
🗂 <b>Proyectos nuevos — 24 dic, 9:00 a.m.</b>
<i>9 proyectos en 3 áreas</i>

💻 <b>Programación y Tecnología (5)</b>
1. <a href="https://www.workana.com/job/...">Título del proyecto</a>
   💰 USD 250 - 500 · 📨 65 propuestas
   👤 Dionisio E. A. (España)

🎨 <b>Diseño y Multimedia (3)</b>
...
✍️ <b>Redacción y Traducción (1)</b>
...
```

Ejemplo matutino: encabezado `🌙 <b>Resumen nocturno — 24 dic, 8:30 a.m.</b>` y subtítulo `Proyectos publicados entre las 7:00 p.m. de ayer y el momento del resumen.`.

- El nombre del cliente se escapa para HTML.
- Si no hay presupuesto visible: `No especificado`.
- Si no hay propuestas: `0 propuestas`.
- Las áreas sin proyectos en el período no se muestran.

## 8. Manejo de errores y seguridad

- **Cloudflare / sesión expirada / login requerido**: el script detecta la página de desafío o el muro de login, escribe un error claro y devuelve código de salida distinto de cero. No marca nada como enviado.
- **Workflow de error de n8n**: se activa con `Error Trigger` y envía un aviso breve por Telegram indicando el workflow, runId y causa resumida.
- **Fallos de red**: reintentos con backoff en el escaneo y en el envío (gestionados por n8n/Telegram node).
- **Secretos**: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` y cualquier credencial viven en `.env`/credenciales de n8n fuera de git. `.gitignore` excluye `.env`, `data/`, `logs/`, `.n8n/`, perfiles de Chrome y archivos temporales.
- **Perfil de Chrome**: se guarda en `~/.workana-monitor/chrome-profile` (fuera del repo) y solo contiene la sesión de Workana usada por el bot.
- **Privacidad**: los mensajes van solo al chat configurado; no se envían datos a servicios de IA ni a terceros.
- **Rate limiting**: una ejecución por hora y 3 navegaciones de categoría; pausas humanas breves entre páginas.

## 9. Estructura de archivos prevista

```
workana-monitor/
├── docs/superpowers/specs/2026-12-23-workana-monitor-design.md
├── scripts/
│   ├── login.js                # abre Chrome persistente para iniciar sesión en Workana
│   ├── scan-workana.js         # --window=hour|morning|init|both, --dry-run, --json
│   ├── commit-run.js           # marca pendientes como notificados
│   ├── lib/
│   │   ├── areas.js            # slugs, etiquetas y URLs
│   │   ├── parser.js           # parseo de tarjetas, presupuesto, propuestas, fechas relativas
│   │   ├── state.js            # lectura/escritura atómica, poda, pending
│   │   └── format.js           # formato de mensajes y partición por 4096 caracteres
├── workflows/
│   ├── workana-hourly.json
│   ├── workana-morning.json
│   └── workana-error.json
├── tests/
│   ├── fixtures/*.html
│   ├── parser.test.js
│   ├── dates.test.js
│   ├── state.test.js
│   └── format.test.js
├── data/                       # runtime, ignorado por git
├── logs/                       # runtime, ignorado por git
├── package.json
├── package-lock.json
├── .env.example
├── .gitignore
└── README.md
```

Scripts npm previstos:

- `npm run login` — abre Chrome con el perfil del bot en Workana para iniciar sesión.
- `npm run scan:dry` — escanea e imprime resultados sin modificar estado.
- `npm run scan:hour` / `npm run scan:morning` — ejecución manual.
- `npm run n8n` — inicia n8n local con la carpeta de datos del proyecto.
- `npm test` — Vitest.

## 10. Pruebas y verificación

1. **Unitarias (Vitest)** con fixtures HTML reales de Workana:
   - Parseo de título, URL, presupuesto fijo/hora/no especificado, propuestas, cliente y país.
   - Parseo de fechas relativas (`minutos`, `casi una hora`, `horas`, `Ayer`, días).
   - Selección de ventana horaria/nocturna y deduplicación.
   - Formateo HTML, escape y partición en mensajes ≤4096 caracteres.
   - Estado: siembra inicial, commit solo tras envío, poda.
2. **Prueba de integración real**:
   - `npm run login` con Chrome visible y sesión de Workana iniciada.
   - `npm run scan:dry` contra Workana: verificar que se obtienen proyectos de las 3 áreas con los 4 campos requeridos.
   - Probar modo headless con el perfil persistente; si Cloudflare bloquea, usar Chrome visible minimizado y documentar la decisión.
3. **Prueba de extremo a extremo**:
   - Crear bot de Telegram y obtener chat ID.
   - Ejecutar flujos de n8n manualmente con un directorio de datos de prueba; confirmar recepción, partición y que no se envían duplicados.
   - Simular fallo de Telegram y confirmar que los proyectos quedan pendientes.
4. **Programación**:
   - Verificar próxima ejecución en n8n y que `launchd` mantiene el proceso.
   - Configurar `pmset` y validar que la Mac despierta a las 8:30 a.m. (prueba controlada).

## 11. Criterios de aceptación

- [ ] Cada hora entre 9:00 y 19:00 (America/Caracas) se evalúan las 3 categorías y, si hay proyectos nuevos, llega un mensaje de Telegram con título+enlace, presupuesto, propuestas y cliente.
- [ ] Si no hay proyectos nuevos, no se envía mensaje.
- [ ] A las 8:30 a.m. llega un único primer resumen con los proyectos publicados entre las 19:00 del día anterior y el momento del despertar/ejecución, sin duplicar los ya enviados y sin enviar nada si no hay proyectos.
- [ ] No hay proyectos repetidos entre resúmenes.
- [ ] Un fallo de Workana o Telegram no pierde proyectos; se reintenta en la siguiente ejecución y se avisa del error.
- [ ] El repo no contiene tokens, cookies ni datos de sesión.
- [ ] `npm test` pasa y el README explica instalación, login, credenciales, operación y recuperación.

## 12. Fuera de alcance

- Enviar propuestas automáticamente en Workana.
- Filtros por presupuesto, habilidades o número de propuestas (se podrán añadir después).
- Canales distintos de Telegram (email, WhatsApp).
- Ejecución en la nube o en un servidor 24/7.
- Uso de modelos de IA para redactar o puntuar proyectos.
- Interacción con la app `aurora` de este repositorio.
