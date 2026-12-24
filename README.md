# Workana Monitor

Telegram notifications for new projects published on Workana in:

- Programming & Technology
- Design & Multimedia
- Writing & Translation

## Schedule (America/Caracas)

- Every hour between 9:00 and 19:00: new projects since the previous run.
- 8:30 a.m.: first summary of the day with projects published between 7:00 p.m. the day before and the wake-up/execution time.
- If there are no new projects, no message is sent.
- Projects published between 8:30 and 9:00 a.m. are included in the 9:00 run.

## Requirements

- macOS with Google Chrome installed
- Node.js 26 (tested with 26.13.0)
- Telegram account with the `@workana_monitor_drf_bot` bot
- Local n8n (`n8n@2.50.19`, included in `package.json`)

## Installation

```bash
npm install
npm install-scripts approve sqlite3 isolated-vm
npm rebuild sqlite3 isolated-vm --foreground-scripts
cp .env.example .env
```

Fill in `.env`:

- `TELEGRAM_BOT_TOKEN`: token provided by @BotFather.
- `TELEGRAM_CHAT_ID`: chat where the notifications are received.

## Log in to Workana (once)

```bash
npm run login
```

Chrome opens with the `~/.workana-monitor/chrome-profile` profile. Log in to Workana; the script automatically detects the session and closes the window.

If Cloudflare blocks headless mode, keep `WORKANA_HEADLESS=false` in `.env` (required on this Mac: visible mode with the persistent profile passes verification).

## Seed the initial state

```bash
npm run scan:init
```

Marks already published projects as seen without sending any messages.

## Tests

```bash
npm test                    # unit + integration + configuration E2E
npm run test:unit
npm run test:integration
RUN_TELEGRAM_E2E=1 npm run test:e2e   # verifies token/chat against Telegram
RUN_LIVE_E2E=1 npm run test:e2e       # scrapes the real Workana with the saved session
npm run scan:dry            # real scan without modifying data/
```

Integration tests use a local HTTP server with Workana fixtures and real Chrome via Playwright, without touching the real site or production state.

## Manual scan of a time range

For a one-off run (for example, the first analysis from a specific hour):

```bash
node scripts/scan-workana.js --window=custom --since=2026-12-23T18:00:00-04:00
```

Generates `data/pending.json` and the messages in JSON; they are then sent and confirmed with `npm run commit-run`.

## Daily operation

n8n runs as a LaunchAgent (`~/Library/LaunchAgents/com.workana-monitor.n8n.plist`) that loads `.env` (from which it takes `TELEGRAM_CHAT_ID` for the Telegram nodes) and uses `NODES_EXCLUDE=[]` and `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` (n8n 2.x disables the Execute Command node and `$env` access by default), and runs:

- `Workana — Resumen horario` (hourly summary; `0 9-19 * * *`, America/Caracas)
- `Workana — Resumen nocturno` (overnight summary; `30 8 * * *`, America/Caracas; first summary of the day)
- `Workana — Alerta de error` (error alert; triggered when a workflow fails)

The `Workana — Alerta de error` workflow must be **active** in n8n (n8n 2.x does not run an inactive error workflow).

Local UI: `http://localhost:5678`

To check the service:

```bash
launchctl print gui/$(id -u)/com.workana-monitor.n8n
tail -f logs/n8n.err.log
```

To wake the Mac at 8:30 a.m. and trigger the first summary of the day (requires an administrator password):

```bash
sudo pmset repeat wakeorpoweron MTWRFSU 08:30:00
pmset -g sched
```

## State and recovery

- `data/state.json`: projects seen, sent, or ignored.
- `data/pending.json`: projects awaiting Telegram confirmation.
- If a send fails, the projects stay pending and are retried on the next run.
- If the Workana session expires: run `npm run login` again.
- If the Mac is off at 8:30, the summary is sent when it powers on and the session starts (and covers from 19:00 the previous day up to the execution time).
- Projects published outside the window (for example, old featured ones) are marked as ignored and are not sent.

## Security

- Do not commit `.env`, `data/`, `logs/`, `.n8n/`, or the Chrome profile.
- The bot token lives in `.env` and in n8n's encrypted credential.
