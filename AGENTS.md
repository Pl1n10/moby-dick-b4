# KanbanOps — Project Guide

> Repo / deploy path / Docker image names still use the legacy slug `moby-dick-b4` (renaming would break the GitHub remote and `/opt/moby-dick-b4/` on the prod VM). The product name as shown in the UI and to users is **KanbanOps**.

## What This Is

A task board for tracking backup-related work items across four platforms: **Commvault**, **Cohesity**, **Data Domain - ZFS**, and **NBU - Banche Estere**. Built for the Mauden backup team (Roberto, Amilcare, Alessio, Marco, Andrea — admins; any other @mauden colleague auto-registers as viewer at first login).

Data persists in **PostgreSQL** via a REST API. Deployed with **Docker Compose** (PostgreSQL + Express API + Nginx) behind the Mauden reverse proxy at `https://kanbanops.mauden.com`.

## Tech Stack

- **Frontend**: React 18.3 + Vite 6.4 (ES modules, CSS-in-JS)
- **Backend**: Express 4 + pg (Node 20)
- **Database**: PostgreSQL 16
- **Deploy**: Docker Compose (3 services: db, api, nginx)
- **Fonts**: JetBrains Mono (mono), IBM Plex Sans (UI) via Google Fonts
- **Date formatting**: Italian locale (`it-IT`)

## Commands

```bash
# Frontend dev (requires backend running on :3000)
npm run dev          # Dev server at localhost:5173 (proxies /api → :3000)
npm run build        # Production build → ./dist
npm run preview      # Preview production build

# Backend dev
cd backend && npm run dev   # Express on :3000 with --watch

# Docker (production)
docker compose up --build   # Starts db → api → nginx on :80
docker compose down         # Stop all services
```

## Project Structure

```
├── index.html                    # Entry point (Google Fonts + /src/main.jsx)
├── vite.config.js                # Vite config (react plugin, proxy /api → :3000)
├── netlify.toml                  # Legacy SPA redirect (Netlify no longer used)
├── docker-compose.yml            # Orchestration: db + api + nginx
├── .dockerignore
│
├── src/                          # ── Frontend ──────────────────────
│   ├── main.jsx                  # ReactDOM.createRoot, StrictMode
│   ├── App.jsx                   # Root component (~90 lines, orchestrates everything)
│   ├── data.js                   # Constants: GROUPS, STATUSES, OWNERS, FREQUENCIES
│   ├── changelog.js              # Voci della finestra "Novità" (vedi sezione "Changelog")
│   ├── styles.js                 # Centralized style object S (palette, fonts, inputs)
│   ├── utils.js                  # Shared utilities
│   ├── index.css                 # Minimal global reset
│   ├── components/
│   │   ├── Header.jsx
│   │   ├── Footer.jsx            # Version + easter egg trigger (7-tap on v1.0) + link "Novità"
│   │   ├── ChangelogModal.jsx    # Finestra "Novità di KanbanOps"
│   │   ├── BitAdder.jsx          # Hidden clicker drawer (Bit Adder game)
│   │   ├── TabNav.jsx
│   │   ├── Toolbar.jsx
│   │   ├── TaskTable.jsx
│   │   ├── TaskRow.jsx
│   │   ├── StatusBadge.jsx
│   │   ├── Highlight.jsx
│   │   ├── RecurringModal.jsx
│   │   ├── OnCallBar.jsx         # Info Reperibile: chi è di turno (admin edita)
│   │   ├── admin/                # Console permessi: Membri / Lavagne / Utenti
│   │   └── editable/
│   │       ├── EditableText.jsx
│   │       ├── EditableSelect.jsx
│   │       ├── EditableCheckbox.jsx
│   │       └── EditableDate.jsx
│   ├── hooks/
│   │   ├── useTasks.js           # Task CRUD + optimistic updates + polling + undo recording
│   │   ├── useSubtasks.js        # Checklist CRUD per task + undo recording
│   │   ├── useRecurring.js       # Recurring templates CRUD (processing is server-side)
│   │   ├── useOnCall.js          # Setting app_settings.on_call (read all, write admin)
│   │   └── useBitAdder.js        # Bit Adder game state + batched server sync
│   └── undo/
│       └── undoStore.js          # Stack undo per-utente (vedi sezione "Undo per-utente")
│
├── backend/                      # ── Backend ───────────────────────
│   ├── package.json
│   ├── Dockerfile
│   ├── .dockerignore
│   ├── migrations/
│   │   └── 001_init.sql          # Schema + seed data (idempotent)
│   └── src/
│       ├── index.js              # Express app, startup, recurring scheduler
│       ├── db.js                 # pg Pool, waitForDb(), runMigrations()
│       ├── recurring-processor.js # Server-side recurring task creation
│       ├── notify.js              # Fire-and-forget assignment notifications (webhook)
│       └── routes/
│           ├── tasks.js          # CRUD + reset + waiting↔status sync
│           ├── recurring.js      # Templates CRUD
│           └── bitadder.js       # Easter egg game endpoints (state/click/buy/leaderboard)
│
└── nginx/                        # ── Reverse Proxy ─────────────────
    ├── Dockerfile                # Multi-stage: builds frontend, serves via nginx
    └── nginx.conf                # SPA fallback + /api/ proxy to api:3000
```

## Architecture

### Docker Compose Services

```
nginx:80  →  /api/*  →  api:3000 (Express)  →  db:5432 (PostgreSQL 16)
          →  /*      →  static files (React build)
```

Startup chain: **db healthy** → **api healthy** → **nginx starts**

### Frontend (src/)

- **App.jsx** — root component, composes Header + TabNav + Toolbar + TaskTable + RecurringModal
- **useTasks hook** — fetches tasks from API on mount, polls every 60s, refetches on window focus, optimistic updates with `lastUpdateRef` debounce
- **useRecurring hook** — CRUD only, processing moved server-side
- **Storico tab** — shows only Closed tasks across all groups

### Backend API

Dal 2026-10-07 l'app è **multi-lavagna** (vedi sezione "Lavagne (multi-tenant)"). Le route di lavagna stanno sotto `/api/t/:slug/…`: il middleware `loadBoard` risolve la lavagna e il ruolo del chiamante, e **ogni query filtra per `req.tenant.id`**. Una route che legge task/template/setting fuori da quel prefisso è un bug di isolamento.

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/health` | Health check (used by Docker healthcheck) |
| GET | `/api/me` | Identità, `isSuperadmin`, `homeBoard` (null = mai scelta → chooser), `memberships` |
| PUT | `/api/me/home` | `{slug}`: sceglie la propria lavagna e ci entra come viewer (mai downgrade) |
| GET | `/api/tenants` | Tutte le lavagne con sezioni (visibilità permissiva) |
| POST/PATCH/DELETE | `/api/tenants[/:slug]` | Super admin: crea/modifica/elimina lavagna (DELETE solo se vuota → 409) |
| POST/PATCH/DELETE | `/api/tenants/:slug/pillars[/:id]` | Super admin: sezioni. Rename a cascata su task/template/operator_groups; DELETE solo se inutilizzata |
| GET/POST/PATCH/DELETE | `/api/users[/:id]` | Super admin: account globali (`displayOwner`, `isSuperadmin`) con le loro membership |
| GET | `/api/t/:slug/tasks` | Task della lavagna, con `position` (ordine manuale) |
| POST | `/api/t/:slug/tasks` | Crea task (sezione validata contro `pillars`) |
| POST | `/api/t/:slug/tasks/reset` | Admin di lavagna: svuota task + template **di quella lavagna** |
| PATCH/DELETE | `/api/t/:slug/tasks/:id` | Modifica campo / elimina (404 se il task è di un'altra lavagna) |
| POST | `/api/t/:slug/tasks/:id/move` | `{beforeId}`: drag & drop, mette il task sopra `beforeId` (null = in fondo) e rinumera la sezione. Scrittura sulla sezione |
| * | `/api/t/:slug/tasks/:taskId/subtasks[/:id]` | Checklist; il task padre deve essere della lavagna |
| GET/PUT/DELETE | `/api/t/:slug/recurring` | Template della lavagna (scrittura: admin di lavagna) |
| GET/PUT | `/api/t/:slug/settings/on_call` | Reperibile corrente; 404 se la lavagna non ha la feature `reperibile` |
| GET | `/api/t/:slug/members/owners` | Picker owner: solo i membri della lavagna |
| GET/PUT/DELETE | `/api/t/:slug/members[/:email]` | Admin di lavagna: membri, ruolo, operator_groups (no self-demote/remove) |
| POST | `/api/t/:slug/members/:email/password` | Admin di lavagna: genera una password a un membro, nei limiti di "Login misto" |
| GET | `/api/bitadder/me` | Easter egg: current player state (auto-INSERT alla prima chiamata) |
| POST | `/api/bitadder/click` | Easter egg: batch delta sync, server clampa rate |
| POST | `/api/bitadder/buy-bot` | Easter egg: spende bit per +1 bot al prezzo corrente |
| GET | `/api/bitadder/leaderboard` | Easter egg: top 10 + propria riga se fuori top |

**Route legacy (transitorie)**: `/api/tasks`, `/api/recurring`, `/api/settings`, `/api/users/owners` puntano alla lavagna `backup` (`loadFixedBoard` in `app.js`), così una tab aperta prima del deploy multi-lavagna continua a funzionare. Da rimuovere qualche settimana dopo il deploy (HANDOFF step 5g). Il frontend nuovo non le usa.

Test backend: `cd backend && npm test` (`node:test`, DB PostgreSQL usa e getta creato e droppato a ogni run; serve un ruolo locale con `CREATEDB`, default `moby/moby`; Entra sostituito da un verifier finto via `setTokenVerifier`). Coprono isolamento tra lavagne e permessi.

### Database Schema (001_init.sql)

**tasks** table:
- `id` UUID PK, `group_name`, `reference`, `description`, `status` (CHECK), `owner`, `priority`, `reperibile`, `waiting`, `deadline` DATE, `recurring_template_id` UUID FK, `position` INT (ordine manuale, migration 015), `updated_at`, `created_at`
- FK: `recurring_template_id → recurring_templates(id) ON DELETE SET NULL`

**recurring_templates** table:
- `id` UUID PK, `group_name`, `reference`, `description`, `owner`, `frequency` (CHECK: daily/weekly/monthly), `scheduled_time`, `last_created_date`, `active`, `created_at`

**app_settings** table:
- `key` TEXT PK, `value` TEXT, `updated_at`, `updated_by`. Setting singleton app-wide. Chiave attiva: `on_call`.

**bit_adder** table (easter egg):
- `email` TEXT PK FK → `users(email)` ON DELETE CASCADE, `bits` BIGINT CHECK ≥ 0, `bots` INT CHECK ≥ 0, `updated_at`
- Una riga per giocatore. Cancellazione di un user via admin panel ⇒ wipe automatico dello score.

### Key Business Logic: Waiting ↔ Status Sync

Implemented symmetrically in both `useTasks.js` (frontend, optimistic) and `routes/tasks.js` (backend, authoritative):

- Setting status → "Waiting" auto-checks `waiting: true`
- Setting status → anything else auto-unchecks `waiting: false`
- Unchecking waiting while status is "Waiting" → status becomes "In Progress"
- Checking waiting manually → status becomes "Waiting"
- **Waiting flag changes do NOT update `updatedAt`** (prevents row jumping in sort)

### Task Data Model (client-side shape)
```js
{
  id: string,          // UUID (generated by DB or crypto.randomUUID())
  number: number,      // Numero progressivo mostrato come MD001… (assegnato dal server, vedi sotto)
  group: string,       // "Commvault" | "Cohesity" | "Data Domain - ZFS" | "NBU - Banche Estere"
  reference: string,   // Incident number or email subject
  description: string, // Multiline problem description
  status: string,      // "New" | "In Progress" | "Waiting" | "Resolved" | "Closed"
  owner: string,       // "Bob" | "Erica" | "Walker"
  priority: number,    // 0–5 integer. 0 = most urgent (P0), 5 = lowest. Default 3
  reperibile: boolean, // Mostra il task nella tab "Info Reperibile" (flag, non copia)
  waiting: boolean,    // Synced with status (see logic above)
  deadline: string,    // "YYYY-MM-DD" or null
  position: number,    // Ordine manuale nella sezione, crescente = in alto (vedi "Ordine manuale")
  updatedAt: string,   // ISO 8601 (auto-updated on edit, except waiting)
}
```

### Constants (src/data.js)
- `GROUPS`: ['Commvault', 'Cohesity', 'Data Domain - ZFS', 'NBU - Banche Estere']
- `STATUSES`: ['New', 'In Progress', 'Waiting', 'Resolved', 'Closed']
- `OWNERS`: ['Bob', 'Erica', 'Walker']
- `PRIORITIES`: [0, 1, 2, 3, 4, 5] — P0 (most urgent) → P5 (lowest); `DEFAULT_PRIORITY` = 3
- `FREQUENCIES`: ['daily', 'weekly', 'monthly']

## Design System

- **Due temi, chiaro e scuro** (dal 2026-10-07): ogni colore negli stili inline è una `var(--token)` definita in `src/index.css` (blocco `:root` = scuro, `:root[data-theme="light"]` = chiaro). **Mai più colori esadecimali negli stili**: un colore nuovo è un token nuovo, in entrambi i blocchi. Eccezioni volute: i badge pastello di status/priorità (`styles.js`, leggibili su entrambi gli sfondi), il bianco sui bottoni colorati, il blu dell'avatar.
- **Preferenza tema**: `users.theme` (`'light'|'dark'|NULL`=segui il sistema, migration 014, `PUT /api/me/theme`), copia in `localStorage` (`kanbanops:theme`, con `'system'` per NULL). Chi esisteva al momento della 014 parte da `'dark'` (il deploy non deve cambiare l'aspetto); i nuovi seguono il sistema. Senza preferenza nota il browser dipinge scuro, non il tema del sistema. Lo script inline in `index.html` imposta `data-theme` su `<html>` prima che parta l'app (niente lampo); `src/theme/theme.js` lo tiene allineato (tasto ☀/◐/☾ nell'header, cambio del tema del sistema, valore di `/api/me` che vince sulla copia locale).
- **Icone: Bootstrap Icons** (pacchetto ufficiale `bootstrap-icons`, font importato in `main.jsx`) tramite `src/components/Icon.jsx` (`<Icon name="x-lg" />`). Niente emoji nell'interfaccia: hanno colori propri che non seguono il tema, le icone prendono `currentColor`. Il significato va nel `title`/`aria-label` del bottone che le contiene.
- **Dark theme**: bg `#0d1117`, text `#e6edf3`, borders `#21262d` / `#30363d`
- **Accent blue**: `#58a6ff` (links, active tab, focus rings)
- **Status colors**: New (blue), In Progress (orange), Waiting (red), Resolved (green), Closed (gray)
- **Style object `S`**: centralized in `styles.js` with `mono`, `sans`, `statusColors`, `inputBase`

## Natale (`src/xmas/`)

Dal 2026-12-17. Uno strato **sopra** il tema chiaro/scuro, non un terzo tema: luci in cima alla pagina, neve, pere, cappello sul titolo, palla di neve col pero sopra il footer, sfondi blu notte (`:root[data-xmas]` in `index.css`). Solo frontend, nessuna migration.

- **Si accende e si spegne da solo**: 1 dicembre – 6 gennaio (`XMAS_SEASON` in `xmas.js`, valutato al caricamento della pagina). Fuori stagione sparisce anche il pulsante. Acceso per tutti di default; chi non lo vuole usa l'alberello nell'header (`localStorage` `kanbanops:xmas`, per browser).
- **Non deve dare fastidio a chi lavora**: la neve è un canvas dietro al testo (`z-index: -1` dentro la root di `App`, che ha `isolation: isolate`: non toglierlo) e non riceve clic; accent, rosso, ambra e verde non cambiano, perché hanno un significato. Con `prefers-reduced-motion` niente neve e luci ferme.
- Un clic su una pera della ghirlanda (o sulla palla di neve) ne fa cadere altre.
- Palette e palla di neve vengono dalla cartolina di auguri aziendale 2026. L'immagine originale **non** sta nel repo (pubblico): solo ispirazione, nessun logo copiato.
- I colori delle illustrazioni (pera, lampadine, cappello) sono esadecimali di proposito, come i badge.

## Auth Placeholder

Header shows "Auth: OFF (Demo)" badge. Future Azure AD integration planned.

## Conventions

- No TypeScript, no linting configured (debito tecnico noto). Test: solo backend, `cd backend && npm test` (isolamento lavagne + permessi)
- All styling is inline (CSS-in-JS objects) — no external CSS files besides index.css reset
- UUIDs via `crypto.randomUUID()` (frontend) or `gen_random_uuid()` (PostgreSQL)
- `window.confirm()` per delete — system dialog, da sostituire (il prompt di reset è stato rimosso dall'UI nel commit `ade7da1`; endpoint `POST /api/tasks/reset` resta vivo per emergenze via curl con JWT admin)
- Ordinamento: sezioni per `position` (ordine manuale, drag & drop); Storico per `updatedAt` desc; Info Reperibile per sezione, poi `position`
- Commit messages: `feat:`, `fix:`, `refactor:`, `chore:` prefissi
- **Owners list dinamica**: `display_owner` valorizzati nella tabella `users`. Popolazione self-service via `/api/me` (auto-INSERT al primo login). Frontend via `OwnersProvider` context, no più `OWNERS` hardcoded.
- **Migrations idempotenti**: `runMigrations()` (`backend/src/db.js`) riapplica TUTTI i file `.sql` ad ogni boot. Ogni migration usa `IF NOT EXISTS`, `ON CONFLICT`, guard `DO $$ BEGIN ... EXCEPTION`, ecc.

## Hidden feature — Bit Adder (easter egg)

> Promemoria per chi tocca il codice in futuro: c'è un piccolo gioco nascosto. Non rompetelo per sbaglio.

**Trigger**: 7 tap rapidi (entro 3 secondi) sulla stringa "KanbanOps v1.0" nel `Footer`. Sblocca per la sessione corrente un drawer espanso sotto il footer normale con tre pannelli: clicker, shop bot, leaderboard.

**Stato**: tabella `bit_adder` (FK su `users(email)`, ON DELETE CASCADE). Persistenza cross-device legata alla mail Entra. Top 10 globale + propria riga se fuori dai top 10. Reset dello score di un utente: cancellare la riga in `bit_adder` (la riga `users` non viene toccata).

**Economia**: prezzo del k-esimo bot = `floor(1024 * 1.15^k)` — il primo bot costa 1 Kibit. Ogni bot genera 1 bit/sec. Curva e base centralizzate in `backend/src/routes/bitadder.js` (`nextBotPrice`).

**Anti-cheat**: client batcha i delta ogni 5s; server clampa a `(50 * elapsedSec) + (bots * elapsedSec * 1.5) + 5`. Non rifiuta mai per evitare di rompere il gioco con tab in background — cappa silenziosamente. La sanity è grossolana per design (è un easter egg, non un competitive ranking).

**Hide button**: collassa al footer normale; lo hook `useBitAdder` resta attivo finché la pagina non si refresha, quindi i bot continuano a ticchettare in background. Per nascondersi davvero (es. collega in ufficio) basta cliccare Hide.

**File coinvolti**:
- `backend/migrations/009_bitadder.sql`
- `backend/src/routes/bitadder.js` (mount in `index.js`)
- `src/hooks/useBitAdder.js`
- `src/components/BitAdder.jsx`
- `src/components/Footer.jsx` (trigger + drawer host)

## Changelog ("Novità")

Link **Novità** nel footer, accanto a "KanbanOps v1.0", che apre la finestra con le novità per data (dal 2026-10-18).

- **Regola: ogni `feat:` (o `fix:`) che un utente nota aggiunge una voce in `src/changelog.js` nello stesso commit.** Il changelog non si genera dai commit: le voci sono scritte in italiano dal punto di vista di chi usa la board ("Ora puoi…"), niente nomi tecnici, niente easter egg.
- Una voce per deploy in prod, datata come il deploy (stessa data del tag `mauden-prod-YYYY-MM-DD`); se il deploy slitta, si corregge la data. Più recenti in cima. Tipi: `new` (Nuovo), `improved` (Migliorato), `fixed` (Corretto).
- **Pallino "non lette"**: compare finché l'utente non apre la finestra dopo la voce più recente (`localStorage` `kanbanops:changelogSeen` = data della prima voce, per browser). Per questo una voce nuova va **in cima con una data più recente**, altrimenti il pallino non si riaccende.
- "KanbanOps v1.0" resta uno `span` col trigger dei 7 tap del Bit Adder: il link sta accanto, mai sopra.

## Undo per-utente

Annulla **l'ultima azione fatta dall'utente in questa tab**, non un rollback globale della board. Trigger: bottone "↶ Annulla" in Toolbar (tooltip = descrizione dell'azione, nascosto ai viewer puri) oppure Ctrl+Z / Cmd+Z (ignorato mentre si scrive in un campo di testo — lì resta l'undo nativo; checkbox/radio/button NON contano come campi di testo, così la spunta sbagliata si annulla anche col focus ancora sulla checkbox).

**Design** (`src/undo/undoStore.js`):
- Stack in memoria di modulo, max 30 entry, per-tab: refresh pagina = cronologia persa (scelta deliberata — è una rete di sicurezza, non un audit trail).
- Ogni mutazione (edit campo task, create/delete task, add/toggle/edit/delete subtask) pusha **sincronicamente** un'entry `{label, run}`; `run()` esegue l'inversa via API. Push sincrono ⇒ un Ctrl+Z rapidissimo colpisce l'azione appena fatta, non la precedente; `run()` attende la richiesta originale prima di invertire, quindi l'inversa non può superarla sul filo.
- **Guardrail anti-conflitto**: prima di invertire, `run()` verifica che il valore corrente sia ancora quello prodotto dall'azione (task: stato client via `registerTasksAccessor`; subtask: GET fresco). Se un collega ha modificato nel frattempo → skip con toast "Undo saltato", mai sovrascrittura cieca.
- Entry consumata anche su skip (un conflitto non si risolve ritentando); se la richiesta *originale* fallisce, il sito chiamante chiama la `discard()` ritornata da `pushUndo` e l'entry muore con il rollback ottimistico.
- **Restore di un task cancellato**: la checklist viene snapshottata SEMPRE prima del DELETE (GET in background, la riga sparisce subito); il restore ri-POSTa il task con lo stesso UUID + `recurringTemplateId` (retry senza se il template è sparito — FK) e ricrea gli item in ordine, ripristinando i flag done.
- Dopo ogni undo riuscito: `refetchTasks(true)` + `emitSubtasksRefresh(taskId)` per riallineare board e checklist montate.
- `skipNotify: true` nel body di POST (restore) e PATCH owner (undo di riassegnazione) evita di rimandare la mail di assegnazione. È un flag client-side su endpoint condivisi: tradeoff accettato per tool interno con utenti fidati — l'alternativa (endpoint di restore server-side) è over-engineering allo stato attuale.

## Ordine manuale (drag & drop)

Richiesta del team (2026-10-16): riordinare i task trascinandoli, "stile Jira". **Decisione: una modifica non sposta più la riga.** Prima ogni edit portava il task in cima (ordine per `updatedAt desc`); tenere quella regola avrebbe disfatto l'ordine trascinato alla prima modifica di un collega.

- **Schema** (`015_task_position.sql`): `tasks.position INT`, crescente = in alto, valori significativi solo dentro una sezione. Backfill una tantum con l'ordine di prima (`updated_at desc` per sezione): al deploy la board è identica. Verificato sul dump di prod del 2026-10-10.
- **Task nuovi in cima**: trigger `trg_assign_task_position` (MIN della sezione − 1) su ogni INSERT senza `position`, quindi vale anche per i ricorrenti. Un task spostato in un'altra sezione (PATCH `group`) finisce in cima a quella.
- **Spostamento**: `POST /tasks/:id/move {beforeId}` rinumera la sezione 0..n-1 in una transazione con lock sulla riga della lavagna (due drag contemporanei si serializzano). Include i task chiusi, che restano nella sequenza ma non si vedono. **Non** tocca `updated_at`. Specchio client: `moveInSection` in `src/utils.js` (stesso tie-break: `position`, `updatedAt desc`, `id`).
- **Ordine condiviso**, uguale per tutti. Trascina chi ha scrittura sulla sezione (admin, operatori); per gli altri la maniglia non c'è.
- **Dove**: solo nelle tab di sezione. Con un filtro o una ricerca attiva la maniglia sparisce, perché lasciare un task fra due righe visibili non dice dove va rispetto a quelle nascoste; la colonna resta (niente salti) e una riga sopra la tabella spiega perché. Storico resta per `updatedAt desc`; Info Reperibile mostra le sezioni nell'ordine della lavagna, ciascuna col suo ordine manuale.
- **UI**: `@dnd-kit` (core/sortable/modifiers, versioni esatte). Ogni task è un suo `<tbody>` (riga + checklist aperta), così la checklist si sposta col task. Maniglia `grip-vertical` come prima colonna, visibile solo al passaggio sul task (classe `.task-grip` in `index.css`, perché serve `:hover`; sempre visibile su touch e col focus da tastiera); solo lei avvia il drag (il resto della riga resta editabile). Funziona anche da tastiera (spazio, frecce, spazio). Collisioni `closestCorners`: con `closestCenter` un task con la checklist aperta (più alto) trascinato in cima finiva secondo.
- **Undo**: Ctrl+Z riporta il task sopra il vicino di prima; saltato se nel frattempo l'ordine attorno è cambiato. Il restore di un task cancellato lo rimette alla sua `position`.

## Info Reperibile

Tab cross-pillar con i task rilevanti per chi è di turno, più l'indicazione di **chi è il reperibile corrente**.

**Il flag NON è una copia.** `tasks.reperibile BOOLEAN` — la tab è una vista filtrata (`WHERE reperibile AND status <> 'Closed'`) sugli stessi task. Modificarli o chiuderli dalla tab modifica/chiude il task originale del pillar: una sola verità, nessun drift, nessuna domanda su "cosa succede se l'originale viene cancellato". Scelta deliberata su alternativa "clone indipendente" (2026-07-20).

- **Checkbox "Rep."**: prima colonna di ogni riga, in tutte le tab (Storico inclusa, lì in sola lettura). Abilitata per chi ha write sul pillar del task — stesso `canWrite` di ogni altra mutazione, nessun permesso nuovo.
- **`updated_at` NON viene bumpato** quando si spunta il flag: una spunta non è una modifica del task (colonna "Updated", ordine dello Storico). In origine serviva a non far saltare la riga in cima, quando le sezioni erano ordinate per `updatedAt desc` (prima della 015). Stessa ratio del vecchio flag `waiting`. Enforced in due punti da tenere in sync: `NO_TOUCH_FIELDS` in `backend/src/routes/tasks.js` e in `src/hooks/useTasks.js` (se solo il client bumpa, la riga salta e poi torna giù al refetch).
- **Evidenza visiva**: un task flaggato mostra una **fascia ambra** sul bordo sinistro della riga + un badge **📟** accanto al reference. La fascia è un `box-shadow: inset`, NON un border: così occupa un canale visivo diverso dal contorno rosso P0 e su una riga che è P0 *e* reperibile l'ambra sta appena dentro il rosso invece di litigare per lo stesso bordo. Ambra e non rosso perché segnala rilevanza di turno, non urgenza.
- **Marker soppressi dentro la tab Info Reperibile** (`highlightReperibile={!isReperibile}`): lì ogni riga è flaggata, evidenziarle tutte non evidenzia niente. Il contorno P0 invece resta anche lì — l'urgenza continua a contare.
- **Task chiusi**: escono dalla tab e finiscono in Storico come qualsiasi altro task. Il flag resta sul record.
- **Undo**: coperto dal meccanismo generico di `updateTask` (Ctrl+Z su una spunta sbagliata funziona anche col focus ancora sulla checkbox — vedi "Undo per-utente").
- **Reperibile corrente**: valore singolo in `app_settings` (key `on_call`), non una turnazione con date. Modificabile **solo dagli admin** dal select in cima alla tab; tutti gli altri lo leggono. Il valore deve essere un `display_owner` esistente — il backend rifiuta con 400 il testo libero, altrimenti un typo romperebbe silenziosamente l'abitudine "assegna al reperibile".
- **`app_settings`** è volutamente generico (key/value): il prossimo setting singleton non ha bisogno di una tabella nuova. `ALLOWED_KEYS` in `backend/src/routes/settings.js` è la whitelist — senza, l'endpoint diventerebbe un key/value store arbitrario per il client.

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/settings/:key` | Legge un setting (auth qualsiasi). Solo chiavi in `ALLOWED_KEYS` |
| PUT | `/api/settings/:key` | Scrive un setting — **admin-only**. Valida `on_call` contro `users.display_owner` |

**File**: `backend/migrations/011_reperibile.sql`, `backend/src/routes/settings.js`, `src/hooks/useOnCall.js`, `src/components/OnCallBar.jsx`, più il flag in `TaskRow`/`TaskTable`/`TabNav`/`App.jsx`.

## Lavagne (multi-tenant)

Dal 2026-10-07 un solo deploy serve più **lavagne** (tenant): `backup` (la lavagna storica) e quelle create dal super admin (prima: Service Manager). Decisione e requisiti in `HANDOFF.md`, "Strategia evoluzione".

- **Schema** (`013_tenants.sql`): `tenants` (slug, nome, `settings` JSONB), `pillars` (sezioni per lavagna), `memberships` (email × lavagna → `role` + `operator_groups`), `users.is_superadmin`, `users.home_tenant_id`. `tenant_id` su `tasks`, `recurring_templates`, `app_settings` (PK `(tenant_id, key)`). I subtask ereditano la lavagna dal task padre.
- **Sezioni = FK**: `(tasks.tenant_id, group_name) → pillars(tenant_id, name)` con `ON UPDATE CASCADE`: rinominare una sezione rinomina task e template; `operator_groups` (array) lo riscrive l'API. `GROUPS`/`VALID_GROUPS` hardcoded non sono più la fonte.
- **`settings`**: `{"idPrefix": "SM", "labels": {"reference": "Attività"}, "features": {"reperibile": false}}`. Una feature è attiva solo se `true` esplicito. Il backend rifiuta i campi di una feature spenta (PATCH `reperibile` → 400, `settings/on_call` → 404).
- **Ruoli**: `is_superadmin` globale (admin ovunque, gestisce lavagne/sezioni/utenti); `admin`/`viewer` + `operator_groups` **per lavagna** in `memberships`. `users.role` e `users.operator_groups` non sono più letti dall'API (restano perché 004/007/008 li riscrivono a ogni boot).
- **Visibilità permissiva** (scelta 2026-10-07): chiunque autenticato legge qualunque lavagna. "Membro" ≠ "può guardare": solo i membri compaiono nel picker owner e possono essere reperibili.
- **Primo login**: `homeBoard = null` → l'utente sceglie la lavagna (`PUT /api/me/home`) e ci entra come viewer.
- **Backfill una tantum**: la migration 013 sposta tutto nella lavagna `backup` solo se `tenants` è vuota — guardia sul contenuto, non sullo slug, così rinominare la lavagna non la fa ricreare al boot.
- **Numerazione per lavagna**: ogni lavagna ha il suo contatore (`tenants.last_task_number`, assegnato dal trigger `trg_assign_task_number` a ogni INSERT senza `number`) e il suo prefisso (`settings.idPrefix`, 1–6 maiuscole; `backup` = `MD`, senza prefisso si mostra `#001`). La sequenza globale della 012 viene eliminata dalla 013; il contatore di `backup` riparte da dove era arrivata la sequenza, quindi i numeri dei task cancellati non si riusano.
- **Invisibile a chi ha una sola lavagna**: il selettore "Lavagna" nell'header compare solo al super admin e ai membri di più lavagne; il nome della lavagna solo quando si guarda una lavagna di cui non si è membri.
- **Frontend**: la lavagna sta nell'URL, `/t/<slug>` (niente router: `src/board/BoardProvider.jsx` legge il path, `pushState` + `popstate`). `BoardGate` decide: `/` → home board (o la prima in demo), primo login → `BoardChooser`, slug sconosciuto → chooser con avviso. `BoardApp` rimonta `App` con `key={slug}`: cambiare lavagna azzera task, filtri e stack di undo (`clearUndo`). Hook e provider di lavagna (`useTasks`, `useSubtasks`, `useRecurring`, `useOnCall`, `OwnersProvider`) usano `useBoard().apiBase`. Sezioni, etichette, prefisso e feature vengono da `useBoard()` / `useLabel` / `useIdPrefix` / `useFeature`; i permessi da `useCanWrite` / `useIsBoardAdmin` (ruolo sulla lavagna corrente, non globale). `GROUPS` non esiste più. Tab attiva ricordata per lavagna (`kanbanops:activeGroup:<slug>`).
- **Console permessi** (`src/components/admin/`, dal menu utente "⚙ Gestione permessi", raggiungibile anche in demo): tab **Membri** della lavagna corrente (admin di lavagna: ruolo, sezioni scrivibili dai viewer, nome owner, aggiunta per email anche di chi non è mai entrato); per il super admin anche **Lavagne** (nome, indirizzo, prefisso ID, nome colonna reference, Info Reperibile on/off, sezioni: aggiungi/rinomina/elimina; nuova lavagna) e **Utenti** (matrice account × lavagne con `—/viewer/admin`, flag super admin, pre-registrazione, eliminazione). Sostituisce `UsersModal`.
- **Le lavagne nuove si creano dalla console, non con una migration**: nomi di sezioni/persone non devono finire nel repo (è pubblico).

## Notifiche di assegnazione

Quando un task viene assegnato a un owner — alla creazione o al cambio del campo `owner` — il backend notifica l'owner tramite un **webhook Power Automate** (il Flow consegna poi via email e/o Teams).

**Flusso**: `routes/tasks.js` (POST, e PATCH con `field=owner`) → `notify.js` `notifyAssignment()` → POST JSON al webhook → Flow Power Automate → email / Teams.

- **Trigger**: `POST /api/tasks` con owner valorizzato (`event: "task.assigned"`); `PATCH /api/tasks/:id` con `owner` cambiato verso un valore nuovo e non vuoto (`"task.reassigned"`, oppure `"task.assigned"` se il task era senza owner).
- **owner → email**: risolto via tabella `users` (`display_owner` → `email`). `display_owner` non è unique: in caso di omonimi si prende il primo con un warning. Nessuna corrispondenza → log + skip silenzioso.
- **Skip auto-assegnazione**: assegnare un task a se stessi non genera notifica.
- **Recurring esclusi**: i task creati da `recurring-processor.js` NON notificano (scelta esplicita, evita ping ciclici quotidiani).
- **Fire-and-forget**: `notifyAssignment()` non viene mai `await`-ato dai route handler, cattura ogni errore e non trasforma mai un fallimento di notifica in un 500. Timeout 10s sul `fetch`.
- **`skipNotify`**: POST e PATCH-owner accettano `skipNotify: true` nel body per sopprimere la notifica. Usato SOLO dall'undo client-side (restore di task cancellato, annullamento di un cambio owner) — l'owner era già stato notificato. Flag fidato lato server (tool interno).
- **On/off**: feature spenta se `NOTIFY_WEBHOOK_URL` è vuota (dev/demo silenzioso; in prod si accende solo settando l'env var, nessun deploy di logica). `APP_PUBLIC_URL` è il link alla board incluso nel payload. **Stato attuale: ATTIVA in prod** (dal 2026-06-04; ferma a settembre per la trial Premium scaduta, ripristinata il 2026-09-28 col Flow senza licenza — vedi sotto).
- **Sicurezza**: l'URL del webhook È la credenziale — vive solo nel `.env` della VM, mai committato.
- **Flow (dal 2026-09-28)**: trigger **"When a Teams webhook request is received"** (connettore Microsoft Teams, *Who can trigger: Anyone*) → Parse JSON (schema con `deadline`/`assignedBy` nullable, senza `required`) → Compose (HTML via `concat(...)`) → **Condition** `toLower(owner.email)` *ends with* `@mauden.com` → ramo True: Send an email (V2), Office 365 Outlook. **Nessuna licenza Power Automate a pagamento**: sono tutti connettori standard, basta la Free inclusa in M365. Il Flow del 2026-06-04 usava "When a HTTP request is received" (**Premium**) su licenza trial ed è morto a settembre quando la trial è scaduta. Non tornare al trigger HTTP senza una licenza Premium/Process comprata.
- **Condition `@mauden.com`**: il destinatario arriva dal payload, quindi senza filtro chi possiede l'URL potrebbe far partire mail dalla casella del proprietario del Flow verso qualunque indirizzo. Non toglierla.
- **Ruotare l'URL**: cancellare e ricreare il trigger **non** cambia l'URL (la firma dipende dalla chiave del Flow + nome trigger, che torna `manual`). Serve **Save As** del Flow → accendere la copia → aggiornare `.env` → **cancellare** l'originale (spento non basta).

Payload inviato al webhook:

```json
{
  "event": "task.assigned | task.reassigned",
  "task": { "id", "group", "reference", "description", "status", "deadline" },
  "owner": { "name", "email" },
  "assignedBy": { "name", "email" },
  "appUrl": "https://kanbanops.mauden.com",
  "timestamp": "ISO-8601"
}
```

`assignedBy` è `null` in demo mode (nessun JWT). **File**: `backend/src/notify.js`, hook in `backend/src/routes/tasks.js`. Env: `NOTIFY_WEBHOOK_URL`, `APP_PUBLIC_URL` — vedi `backend/.env.example`.

## Case vendor sulla lavagna (integrazioni)

Dal 2026-11-23, **in prod dal 2026-11-26** (l'integrazione Cohesity vera va ancora collegata dalla console). I case aperti sui portali di supporto dei fornitori diventano task, con una **linguetta a cartellina** sopra la riga (numero e stato del case, link al case). Primo fornitore: **Cohesity** (`support.cohesity.com`, che dopo la fusione con Veritas copre anche NetBackup). Decisioni di Roberto: tutti i case aperti, stato del task che segue il case, linguetta sul bordo della riga, e (2026-11-23) **pensato per più lavagne e più fornitori fin dalla prima migration**.

- **Modello:** un'**integrazione** = un account su un portale, collegato a **una lavagna** e a **una sezione** di quella lavagna. Una lavagna può averne quante vuole, anche dello stesso fornitore (es. "Cohesity · Cliente A" e "Cohesity · Cliente B" sulla lavagna SM), ognuna con la sua sessione. Nome unico per lavagna.
- **Chi le gestisce:** l'**admin della lavagna** (e il super admin, admin ovunque), dalla console → **Integrazioni · <lavagna>**. Un admin non vede né tocca quelle di altre lavagne: ogni query filtra per `tenant_id`, e un id di un'altra lavagna risponde 404 come un task.
- **Isolamento nello schema:** `integrations(tenant_id, group_name)` → FK su `pillars` della stessa lavagna (segue le rinomine; se la sezione viene eliminata l'integrazione resta senza destinazione e la sync lo dice). `vendor_cases(tenant_id, integration_id)` → FK composta su `integrations(tenant_id, id)`: un case non può dichiarare una lavagna diversa da quella della sua integrazione.
- **Fornitori = moduli**, non migration: `backend/src/integrations/providers/` (interfaccia descritta in `index.js`: credenziale da incollare con le istruzioni, `fetchCases`, mappa stati/priorità, `waitingOnUs`, link al case, descrizione del task). `integrations.provider` è testo validato dal registro. La sessione sta in `integrations.credentials` (JSONB, forma decisa dal fornitore). Console e linguetta prendono nome e istruzioni dal registro: un fornitore nuovo non tocca il frontend.
- **Sincronizzazione** (`backend/src/integrations/sync.js`, ogni `INTEGRATIONS_SYNC_MINUTES`, default 15, `0` = spenta): tutte le integrazioni attive di tutte le lavagne, una dopo l'altra; ogni chiamata a un portale ha un **timeout di 30 s** (`providers/http.js`), quindi un portale bloccato ritarda le altre al massimo di quello e un errore resta sulla sua integrazione. Una sync alla volta per integrazione.
- **Regole sui task:** ogni case aperto diventa un task, una volta sola, nella sezione dell'integrazione (owner vuoto, nessuna notifica, numerato con il contatore della sua lavagna). Stato e priorità seguono il case **solo quando cambia il case**: uno stato messo a mano resta finché il fornitore non muove il case. Reference, descrizione, owner, scadenza e checklist sono del team, scritti solo alla creazione. Un task specchio cancellato **non viene ricreato** (`vendor_cases.task_id` senza FK, di proposito: l'undo della cancellazione rimette lo stesso UUID e la linguetta torna da sola). Un case chiuso non chiude un task con la checklist aperta: va in Resolved. Eliminare un'integrazione cancella i suoi case: i task restano, senza linguetta.
- **Assegnare un case:** a mano, dalla cella Owner, che sui task senza owner mostra «Assegna…» (`emptyLabel` di `EditableSelect`; fino al 2026-12-18 la cella vuota non era cliccabile). Nessun owner automatico.
- **Solo lettura, di proposito:** niente commenti e niente apertura di case da KanbanOps su API che nessuno ha documentato.
- **Dati:** di un case si tengono numero, oggetto, stato, priorità, prodotto, cluster, origine, date. Niente nomi o mail dei contatti. Le sessioni sono **write-only** (l'API non le restituisce mai) ma stanno in chiaro nel DB, quindi anche nei dump di `engage`.
- **Collegare / rinnovare una sessione: pulsante Connetti** (dal 2026-11-23). Una pagina web non può leggere la sessione di un altro sito (cookie HttpOnly di un altro dominio, login in iframe vietato da Salesforce), e far fare il login al server è escluso: la pagina di login di Cohesity ha **reCAPTCHA**, aggirarlo è anti-bot evasion. Quindi il ponte è un'**estensione del browser**, `extension/` (README lì): Connetti → l'estensione apre il login del portale in una finestrella → login fatto dalla persona (password, captcha e MFA suoi) → l'estensione prende il cookie di sessione, lo passa alla pagina di KanbanOps (`src/connector.js`, `postMessage` col content script, solo su `kanbanops.mauden.com`), che lo salva con `PATCH …/integrations/:id` e i permessi di chi è loggato → l'estensione **cancella la sessione dal browser** (se il browser la riusasse butterebbe fuori la board) e chiude la finestra. Senza estensione resta "incolla la sessione a mano". Un portale nuovo va aggiunto anche nell'estensione (`PROVIDERS`, `host_permissions`). Unica alternativa pulita senza estensione: un accesso ufficiale del fornitore (client OAuth o API con chiave), da chiedere a Cohesity.
- **Pulsante «Case fornitori»** (dal 2026-11-26, richiesta di Roberto: i Resolved restano finché Cohesity non chiude il case e la sezione si affolla): nasconde **tutti** i task con `vendorCase`, qualunque stato. Compare in Toolbar solo se la vista ha dei case; vale nelle sezioni e in Info Reperibile, **non in Storico**. Ricordato per lavagna e per browser (`kanbanops:hideVendorCases:<slug>`). Non è un filtro: "Clear" non lo spegne e **il drag resta attivo** (il drop vuol dire "sopra il prossimo task visibile", i case nascosti restano dove sono). Con una **ricerca** attiva i case tornano visibili, così un numero di case si trova sempre. Il contatore delle tab continua a contare anche i case.
- **Striscia di avviso** (`src/components/IntegrationsAlert.jsx`): agli admin della lavagna, in cima, quando un'integrazione attiva ha un errore (tipicamente sessione scaduta), con il pulsante che apre la console su Integrazioni. Si aggiorna ogni 5 minuti e al ritorno sulla scheda.
- **Un login per integrazione.** Se la stessa sessione è usata in due posti (due integrazioni, browser e board, devbox e VM), il primo che la rinnova butta fuori l'altro.
- **Test:** `backend/test/integrations.test.js`, con un portale finto multi-account che rifiuta i refresh token già usati: isolamento fra lavagne, due account sulla stessa lavagna, portale bloccato, sessione scaduta, regole sui task. Nessun test chiama un portale vero.

**Cohesity, cosa sappiamo del portale** (verificato a mano il 2026-11-23, nessuna API ufficiale):
- `GET /api/cases` → `{response: [Case Salesforce…]}`, tutti i case dell'account (anche chiusi) in una chiamata. Link a un case: `/cases/c/{Id}` (Id Salesforce, non `CaseNumber`).
- Login solo da browser (OAuth PKCE su `my.cohesity.com`, Salesforce). Poi due cookie HttpOnly: `access_token` (JWE, ~58 min, path `/`) e `refresh_token` (8 h, **path `/auth/refresh`**, per questo DevTools non lo mostra dalla pagina principale). `POST /auth/refresh` con il solo `refresh_token` dà una coppia nuova: **il token ruota**, il nuovo va salvato prima di tutto. `sid`, `sid_Client`, `inst`, `oid` sono cookie Salesforce e non servono.
- Stati: Customer pending e Dispatch/RMA pending → Waiting; Work in progress e Customer Updated → In Progress; Solution provided/monitoring, Close Pending, Resolved - Customer Updated → Resolved; Closed e Duplicate → Closed; sconosciuto → In Progress. Priorità P1–P4 → P1–P4 (P0 resta una scelta umana). Linguetta **ambra** quando il case è in *Customer pending*, cioè quando Cohesity aspetta noi.

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/t/:slug/integrations/providers` | Admin di lavagna: fornitori collegabili, con le istruzioni per la sessione |
| GET | `/api/t/:slug/integrations` | Admin di lavagna: integrazioni della lavagna e loro salute (mai le sessioni) |
| POST | `/api/t/:slug/integrations` | `{provider, name, group?}`: nasce spenta e senza sessione |
| PATCH | `/api/t/:slug/integrations/:id` | `{name?, enabled?, group?, credential?}`; una sessione nuova azzera l'errore |
| DELETE | `/api/t/:slug/integrations/:id` | Elimina; i task restano senza linguetta |
| POST | `/api/t/:slug/integrations/:id/sync` | Sincronizza adesso e restituisce l'esito |

**File**: `backend/migrations/017_vendor_cases.sql`, `backend/src/integrations/sync.js`, `backend/src/integrations/providers/{index,http,cohesity}.js`, `backend/src/routes/integrations.js`, `src/components/admin/IntegrationsPanel.jsx`, `src/components/IntegrationsAlert.jsx`, `src/connector.js`, `extension/`, `CaseTab` in `src/components/TaskRow.jsx`.

## Operations & deploy strategy

- **Deploy in un comando: `engage`** (dal 2026-10-19). `scripts/engage`, linkato sulla VM in `/usr/local/bin/engage`: controlla che il checkout sia su `main` e pulito → `git pull --ff-only` → **dump del DB** in `~/backups/kanbanops/` (tiene gli ultimi 20) → procedura qui sotto → aspetta `/api/health` (90 s) → salva il commit deployato in `~/.kanbanops-engaged`. Se main non ha niente di nuovo non fa nulla (`engage --force` per ricostruire comunque). Non fa mai rollback da solo: se l'API non risponde stampa i comandi per tornare al commit precedente (più il restore del dump se c'era una migration), e finché il checkout resta fermo su quel commit `engage` si rifiuta di partire. Tutto il corpo sta in `main()` chiamata all'ultima riga, perché il `git pull` può riscrivere lo script mentre bash lo sta leggendo: non togliere questa struttura. La procedura manuale qui sotto resta valida ed è quella che lo script esegue.
- **Deploy in produzione**: VM `mauden-ubuntu` con `docker-compose` v1.29.2 (con trattino, NON `docker compose`). `docker compose up -d --build` sulla VM fallisce con `unknown shorthand flag: 'd' in -d` perché il plugin Compose v2 non è installato. Procedura standard per applicare modifiche di codice o `.env`:
  ```bash
  cd /opt/moby-dick-b4
  git pull origin main
  docker-compose build
  docker ps -aq --filter name=moby-api --filter name=moby-nginx | xargs -r docker rm -f
  docker-compose up -d
  ```
  Mai `docker-compose up -d --build` (bug `KeyError: 'ContainerConfig'` con docker-compose v1.29.2 su recreate dopo rebuild). Se il bug è già scattato su nginx: `docker-compose rm -f nginx && docker-compose up -d nginx`. `moby-db` non viene toccato dal recreate.
- **Tag di produzione**: convention `mauden-prod-YYYY-MM-DD`. Ogni snapshot stabile in produzione riceve un tag annotato. Permette rollback puntuali e — più importante — fa da ancora di sicurezza prima di deploy rischiosi come la migrazione multi-tenant. Tag attivo: `mauden-prod-2026-11-26` → `c80fa20` (case Cohesity, password dagli admin di lavagna, ricerca utenti, codice del login misto con `.env` ancora su `local`; contiene le migration 016 e 017). Precedente: `mauden-prod-2026-10-18` → `a78a6ad` (drag & drop con maniglia al passaggio, changelog "Novità"). Prima: `mauden-prod-2026-10-10` → `0fddd0a` (multi-lavagna, tema chiaro, Bootstrap Icons). Prima ancora: `mauden-prod-2026-10-07` → `54ea5cd` (numerazione task MD001…, ultimo stato pre-multi-lavagna: rollback = questo tag + restore del dump del 2026-10-10).
- **Pinning del deploy a un tag**: non attivo e, dopo la decisione multi-tenant del 2026-10-07, non più previsto. La VM fa `git pull` su `main`; prima di ogni deploy rischioso si tagga lo stato di prod.
- **Multi-tenant (2026-10-07, sostituisce la vecchia "fork strategy")**: per dare la lavagna anche al Service Manager si aggiunge la multitenancy nello stesso repo/deploy (lavagne = tenant, super admin, console permessi), non un fork. Requisiti, razionale e domande aperte in `HANDOFF.md` sezione "Strategia evoluzione". Pillar, label e feature per lavagna vanno resi data-driven: niente nuovi hardcode.

## Upgrade TODO

### Refactor strutturale
- [x] Spezzare App.jsx in componenti separati
- [x] Estrarre logica task in custom hook `useTasks.js` + `useRecurring.js` + `useSubtasks.js`
- [x] Centralizzare stili in `styles.js`
- [ ] Sostituire hover JS (`onMouseEnter`/`onMouseLeave`) con CSS `:hover` (P3)

### Feature UX
- [x] Split tab "NetBackup + Data Domain" → "Data Domain" + "NBU - Banche Estere"
- [x] Rinominato pillar "Data Domain" → "Data Domain - ZFS" (migration 008, riflette la natura ZFS-based dello storage in produzione)
- [x] Link cliccabili nelle description di task e subtask (auto-detect URL `https?://`, target `_blank`, `rel="noopener noreferrer"`) — utile per puntare a documenti SharePoint. Componente `src/components/Linkify.jsx`, integrato in `TaskRow`, `EditableText` (prop `linkify`) e `SubtaskList` (sia read-only che scrivibile: dal 2026-07-16 i subtask scrivibili sono click-to-edit, quindi link e highlight funzionano anche lì).
- [x] **Evidenziazione match di ricerca nei subtask** (2026-07-16) — la ricerca già matchava il testo delle checklist (riga auto-espansa); ora il match è anche evidenziato con `<mark>` per tutti gli utenti. I subtask scrivibili sono passati da `<input>` sempre montato a click-to-edit (`EditableSubtaskDescription`: span con `Linkify`+`Highlight`, input on click, commit su blur/Enter, Escape annulla — variante deliberata del pattern `EditableText`, non consolidata per via di saving-state async e stili done/strikethrough propri).
- [x] **Undo per-utente** (2026-07-16) — bottone "↶ Annulla" in Toolbar + Ctrl+Z. Vedi sezione "Undo per-utente".
- [x] ~~Export CSV del gruppo attivo~~ → **Export Excel** (2026-10-19, richiesta del team): vero `.xlsx` dei task visibili (rispetta filtri e ricerca), `src/exportXlsx.js` con `write-excel-file` (versione esatta), caricato solo al clic (`import()` in `App.jsx`) per non appesantire il bundle. Header in grassetto e bloccato, descrizioni a capo, colori di stato come nella board, P0 rosso. **Date vere** (Excel le ordina e le filtra): la libreria converte in UTC, quindi `exportXlsx.js` costruisce le `Date` dai campi locali (`wallClock`, `calendarDay`); non sostituirle con `new Date(iso)`, sposta l'ora di 1–2h. Il CSV è stato tolto, non affiancato.
- [x] ~~Reset con conferma testuale "RESET" (`window.prompt`)~~ — bottone rimosso dall'UI (`ade7da1`). Endpoint `POST /api/tasks/reset` rimane vivo per emergenze via curl admin.
- [x] **Footer professionale** con versione (`KanbanOps v1.0 · © 2026 Mauden`). Include easter egg "Bit Adder" — vedi sezione dedicata sopra.
- [x] **Subtasks checklist** — tendina espandibile sotto la row, badge "N/M", vincolo "padre non chiudibile con subtask aperti" enforced backend. Fix 2026-07-07 by GPT-5/Codex: editing descrizione con draft locale e salvataggio su blur/Enter per evitare PATCH concorrenti per-keystroke; `useSubtasks` ora gestisce HTTP non-ok, rollback optimistic su PATCH/DELETE fallite e sincronizza `subtasksText` nel parent per la ricerca.
- [x] **Paginetta admin users** — `UsersModal` raggiungibile dal `UserMenu` (admin-only). CRUD su tabella users: inline edit display_owner, role select, hide (set NULL), remove, manual add. Guardrail anti-lockout (admin non può demotare/cancellare se stesso). Colonna **Scope** con 4 checkbox (Cmv/Coh/DD/NBU) per assegnare `operator_groups` ai viewer (capability additiva, ignorata per gli admin).
- [x] **Ruoli operator per-pillar** — colonna `users.operator_groups TEXT[]`. Viewer con scope `['Commvault']` diventa RW sul pillar Commvault (RO altrove). Enforcement granulare su tasks + subtasks lato backend (`canWrite` helper + `loadUserContext` middleware). UI Toolbar/TaskTable disabilitano azioni fuori scope, badge UserMenu mostra gli scope. **Recurring resta admin-only — iterazione 2 nello HANDOFF.**
- [x] **Notifiche di assegnazione** — webhook Power Automate quando un task viene assegnato/riassegnato a un owner. Backend `notify.js` (fire-and-forget), consegna email/Teams gestita dal Flow. Vedi sezione "Notifiche di assegnazione".
- [ ] **Notifiche — anti task-vuoto** (P3): la mail parte all'impostazione del campo `owner` col contenuto del task *in quel momento*, quindi assegnare prima di compilare manda una mail con reference/description vuoti. Da valutare: (a) guardrail in `notify.js` che salta la notifica se `reference` e `description` sono entrambi vuoti; (b) hint UI vicino al campo owner ("compila reference e descrizione prima di assegnare"). Per ora gestito come raccomandazione di workflow ("owner per ultimo"), nessun codice.
- [x] **Info Reperibile** (2026-07-20) — tab cross-pillar + flag `reperibile` sui task + reperibile corrente impostabile dagli admin. Vedi sezione "Info Reperibile".
- [x] **Numerazione task MD001…** (2026-10-07) — colonna `tasks.number` (migration 012): i task esistenti numerati una volta per `created_at`, i nuovi dal `DEFAULT nextval('task_number_seq')` (vale anche per i ricorrenti). Prefisso e padding sono solo presentazione (`formatTaskCode` in `src/utils.js` e `backend/src/notify.js`, da tenere uguali). Colonna "ID" in tabella, ricercabile, in testa all'export Excel, `task.code` nel payload delle notifiche. Un numero non si riusa mai, tranne dall'undo della cancellazione dello stesso task (il POST accetta `number` solo se la sequenza l'ha già emesso; doppione → 409).
- [ ] Sostituire `window.confirm()` con modal custom dark theme (P2)
- [ ] Drag & drop ordinamento subtasks (P3) — campo `position` già nel schema, manca solo l'UI handle (`@dnd-kit/sortable`)
- [x] **Drag & drop riordinamento task** (2026-10-16) — ordine manuale condiviso, stile Jira. Vedi sezione "Ordine manuale (drag & drop)".

### Solidità tecnica
- [ ] ESLint + Prettier (P3)
- [ ] Vitest + React Testing Library + Supertest (P3): role enforcement BE, vincolo close con subtask aperti, optimistic updates useSubtasks, filtri toolbar
- [ ] Migrazione TypeScript progressiva (P4)
- [ ] **Backup off-host** (P1, decisione utente pending dal 2026-05-12) — chiedere al team backup Mauden se la VM `mauden-ubuntu` è coperta dai job NBU/Cohesity esistenti

### Futuro
- [ ] Task comments / history / audit trail (P4)
- [ ] **Forse — autodeploy** (discusso il 2026-10-18, non deciso). Modello **pull**: un timer systemd sulla VM controlla GitHub, perché GitHub non raggiunge la VM nella rete Mauden (niente Actions via SSH, niente webhook in ingresso). Grilletto = **nuovo tag `mauden-prod-*`, non ogni push su `main`**: le migration girano al boot dell'API, quindi una modifica di schema non deve andare in prod senza un gesto umano. Sequenza: `git fetch --tags` → dump DB → checkout del tag → procedura standard (docker-compose v1: build, rm, up) → check `/api/health` → se fallisce torna al tag precedente (con una migration di mezzo serve anche il restore del dump) → opzionale avviso Teams via Power Automate. **Scartato** il runner GitHub self-hosted: il repo è pubblico, una PR di chiunque eseguirebbe codice sulla VM aziendale. Stima: script bash ~50 righe + unit systemd, da provare prima in locale.
- [x] Priority field sui task — colonna `priority` INT 0–5 (P0=urgentissimo … P5=minima), default P3. Badge `P0..P5`, P0 evidenziato con bordo rosso sul perimetro riga. Migration 010. Sorting invariato (`updatedAt desc`)
- [x] Backend API per sync multi-dispositivo (Express + Postgres)
- [x] Docker Compose deployment (3 servizi: db + api + nginx)
- [x] Auth Entra ID (vedi sotto)

### Rebranding KanbanOps — cosa è ancora "Moby Dick"

Il prodotto si chiama **KanbanOps** ma diverse cose tecniche mantengono lo slug `moby-dick-b4`. Lista in ordine di costo/rischio crescente. Ogni voce è opzionale.

- [ ] **Display name app Entra** (oggi: "Moby Dick B4") — Portal Entra → App registrations → Branding & properties → cambia in "KanbanOps". **Zero rischio**, zero downtime, niente da toccare in codice. Lo cambierei senza pensarci.
- [x] **Hostname produzione** — cutover a `kanbanops.mauden.com` completato 2026-05-18 (cutover secco, nessun utente in prod). Vhost + TLS sull'RP Mauden, redirect URI nell'app Entra sostituito, `VITE_AZURE_REDIRECT_URI` aggiornato sulla VM, nginx rebuildato. Login SSO funzionante dal nuovo host.
- [ ] **Repo GitHub** (oggi: `Pl1n10/moby-dick-b4`) — Rinomina il repo. GitHub mantiene un redirect dal vecchio URL, ma il `git remote` sulla VM va aggiornato. `/opt/moby-dick-b4` può rimanere come path locale o si sposta in `/opt/kanbanops` con un `mv`. Medio rischio se gestito con cura.
- [ ] **Container Docker** (`moby-db`, `moby-api`, `moby-nginx`) — Modificare `container_name` in `docker-compose.yml`. Healthchecks e logs interni hanno alcuni riferimenti hardcoded — grep prima di committare. Disservizio durante il recreate (qualche minuto).
- [ ] **Application ID URI** (oggi: `api://7e8814ac-…`) — **Sconsigliato**. È solo nei JWT, nessuno lo legge mai. Cambiarlo significa update `AZURE_API_AUDIENCE` + `VITE_AZURE_API_SCOPE` nel `.env` + rebuild + tutti gli utenti ri-loggano (token in cache hanno l'audience vecchia). Costo > beneficio.
- ❌ **Client ID** (`7e8814ac-…`) — **Non si tocca**. È l'identità immutabile dell'app. Per averne uno nuovo serve creare una nuova app registration da zero e abbandonare la vecchia. Mai farlo se non per emergenza (token leak).

## Login misto: Microsoft + password per gli esterni

Dal 2026-11-25 (codice in prod dal 2026-11-26, **non ancora attivo**: la VM gira con `AUTH_MODE=local`; procedura in `HANDOFF.md`). L'IT ha creato l'app dedicata sul tenant nuovo (`EU-Mauden-KanbanOps`, client ID `907bd465-dce5-45df-b0a6-df5151266bc4`, tenant `dd29478d-…`). Intanto il management del team passa ad Accenture (operativo fra due mesi, ma i colleghi Accenture lavorano già sulla board) e i loro account `@accenture.com` stanno in un altro tenant. Decisione di Roberto: tornare a Microsoft per chi è nel tenant **e tenere la password per chi non c'è**.

- **`AUTH_MODE=hybrid`** (backend) + **`VITE_AUTH_MODE=hybrid`** (build nginx) + **`ENTRA_DOMAINS=mauden.com`** (obbligatoria: senza, l'API non parte). Servono sia le variabili Entra sia `LOCAL_AUTH_SECRET`.
- **Chi entra come**: un account di un dominio in `ENTRA_DOMAINS` entra **solo** con Microsoft. Login e "Primo accesso" a password gli rispondono `403 use_microsoft` prima ancora di cercare l'account; le sessioni a password aperte prima del passaggio smettono di valere (`localVerifyToken`); la console non gli genera password e nella colonna **Accesso** mostra "Microsoft". Le password scelte dal 2026-11-05 restano nel DB ma sono inerti. Motivo: una password accanto a Microsoft sarebbe una seconda porta, più debole. Tutti gli altri entrano con email + password, **solo se pre-registrati** dalla console Utenti, con la password generata da un super admin (niente finestra di auto-attivazione: `LOCAL_AUTH_CLAIM_UNTIL` vuota o passata).
- **Token**: il backend li smista dall'header, HS256 = nostri (`LOCAL_AUTH_SECRET`), il resto va alla verifica Entra. Ogni verificatore fissa il suo algoritmo, quindi lo smistamento non permette di farne passare uno per l'altro. Identità = email in entrambi i casi: ruoli, membership e super admin non cambiano.
- **Schermata di login**: "Accedi con Microsoft" in cima, sotto il form email/password per gli altri account. Una mail di un dominio del tenant viene fermata già nel browser (`/api/auth/config` restituisce `entraDomains`). Nel browser vince una sessione a password se c'è, altrimenti MSAL.
- **Password date dagli admin di lavagna** (2026-11-25): nella tab **Membri** c'è la colonna Accesso con "Nuova password", così l'attivazione di un esterno non passa per forza dal super admin. Un admin di lavagna può darla solo a un membro della sua lavagna che **non è super admin** e che **non fa parte di lavagne di cui lui non è admin** (`CAN_ISSUE` in `routes/members.js`): una password è un modo per presentarsi come quella persona, e senza il limite l'admin della lavagna A potrebbe prendersi i permessi che un collega ha sulla lavagna B. Negli altri casi la cella mostra un lucchetto "super admin" e la password la dà il super admin dalla tab Utenti. "Azzera" resta solo al super admin. Ogni reset va nel log (`Local auth: password of … reset by … (board …)`).
- **Se un giorno gli Accenture diventano ospiti B2B del tenant** (o cambia il tenant): si aggiunge il dominio a `ENTRA_DOMAINS` e passano a Microsoft senza toccare il codice.
- **Se il login Microsoft si rompe**: i super admin sono `@mauden.com` e quindi non hanno password utilizzabile. Ripiego: `AUTH_MODE=local` + `VITE_AUTH_MODE=local` nel `.env` e `engage --force` (le password locali tornano valide), oppure il backup del `.env` della procedura.
- **Test**: `backend/test/hybrid-auth.test.js` (verificatore Entra finto via `setEntraVerifier`, il resto vero).

## Login locale (ripiego senza Entra)

Dal 2026-11-05. Il tenant Entra vecchio è morto e sul nuovo l'app non è sotto il nostro controllo (l'IT ha anche tolto il redirect URI all'app di test: `AADSTS500113`). Decisione di Roberto: **login indipendente**, niente Entra, niente Power Automate, niente IT. Si accende con `AUTH_ENABLED=true` + `AUTH_MODE=local` (backend) e `VITE_AUTH_ENABLED=true` + `VITE_AUTH_MODE=local` (build nginx). Default `entra`: tornare a Microsoft = togliere le due righe `*AUTH_MODE` + `engage --force`.

- **Identità invariata**: il token locale ha lo stesso claim `preferred_username` (= email) di quello Entra, quindi ruoli, membership, owner, super admin e Bit Adder restano quelli. Entra **solo chi è già in `users`** (niente auto-registrazione): un collega nuovo va pre-registrato dalla console Utenti.
- **Attivazione**: finché è aperta la finestra `LOCAL_AUTH_CLAIM_UNTIL` (ISO 8601), chi non ha password se la sceglie al primo accesso ("Primo accesso", minimo 10 caratteri). Poi è **bloccata**: da solo non la cambia più. Dopo la finestra, senza password si entra solo con una password data da un super admin.
- **Super admin esclusi dall'attivazione libera**: chi attiva per primo un account se lo prende, e per un super admin vorrebbe dire tutta la console. La loro password si imposta solo sulla VM: `docker exec moby-api node src/scripts/set-password.js <email>` (stampa una password casuale, una volta). Lo stesso script è il ripiego se un super admin resta chiuso fuori.
- **Password dimenticata / account preso da altri**: console → Utenti → colonna **Accesso** → "Nuova password" (generata, mostrata una volta sola, da mandare su Teams) oppure "Azzera" (torna "da attivare": nella finestra il collega se la risceglie). Solo super admin.
- **Sessioni**: token HS256 firmato con `LOCAL_AUTH_SECRET` (≥32 caratteri, l'API non parte senza; cambiarlo slogga tutti), validità 7 giorni, in `localStorage` (`kanbanops:session`). Il token porta `pwv` = `password_set_at` in ms e il verificatore lo confronta col DB a ogni richiesta: **reset, azzeramento o cancellazione dell'account chiudono subito tutte le sessioni** di quell'utente. Il frontend, a un 401 con il proprio token, torna alla schermata di login.
- **Tentativi**: 10 password sbagliate in 15 minuti bloccano quell'email per il resto della finestra. In memoria e per email, non per IP: dietro nginx e il proxy Mauden l'IP è sempre lo stesso. In più un **tetto globale**: 50 login falliti di qualunque tipo (anche su email inesistenti) in 15 minuti sospendono tutti i login nuovi finché i più vecchi escono dalla finestra, contro chi prova una password ovvia su tutti gli account. Le sessioni già aperte non ne risentono. E un **limite per IP** (il fail2ban dell'app: fail2ban vero sulla VM non serve, lì ogni richiesta arriva dall'IP del reverse proxy e un ban bloccherebbe tutti): 20 tentativi falliti da uno stesso IP in 15 minuti bloccano quell'IP. L'IP è la voce di `X-Forwarded-For` aggiunta dal reverse proxy Mauden, contata da destra (`TRUST_PROXY_HOPS`, default 2): il proxy **accoda** l'header, quindi la voce più a sinistra la sceglie il client (verificato il 2026-11-05 con un `1.2.3.4` finto arrivato in testa).
- **Password ovvie rifiutate alla scelta** (`weakPasswordReason` in `localAuth.js`): nome o cognome dell'email, parole come password/mauden/kanbanops/backup, mesi e stagioni (anche con numeri e simboli attorno), sequenze, solo cifre, caratteri ripetuti. Le password generate dalla console non passano da lì.
- **Audit**: una riga in `docker logs moby-api` per ogni tentativo, `Local auth: <evento> email="…" ip=… xff="…" reason=…` (`xff` = catena grezza, per verificare `TRUST_PROXY_HOPS`) (`login_ok`, `login_failed`, `login_refused`, `claim_ok`, `claim_refused`, `claim_failed`, reset e azzeramenti). `docker logs moby-api 2>&1 | grep "Local auth"` per vedere chi è entrato. L'IP è quello del proxy fidato (vedi sopra), non il primo valore dell'header.
- **Niente CORS** (dal 2026-11-05, pacchetto `cors` tolto): SPA e API stanno sulla stessa origine, quindi nessun altro sito può leggere le risposte dell'API dal browser di un collega.
- **Hash**: scrypt di `node:crypto` (N=2^14, r=8, p=1), formato `scrypt$N$r$p$salt$hash`. Nessuna dipendenza nuova. Migration `016_local_auth.sql` (`password_hash`, `password_set_at`, `password_set_by` = `self` / email dell'admin / `cli`).
- **Rischio accettato**: durante la finestra chiunque raggiunga la board e conosca l'email di un collega non ancora attivato può attivarlo al posto suo. Il collega se ne accorge ("Questo account ha già una password") e un super admin resetta. Per questo la finestra è breve e va annunciata al team.

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/auth/config` | Pubblico: `mode`, `claimOpen`, `claimUntil`, `passwordMin` |
| POST | `/api/auth/login` | Pubblico: `{email, password}` → `{token, user}`. Errori con `code`: `not_registered`, `not_activated`, `wrong_password`, `locked` |
| POST | `/api/auth/claim` | Pubblico, solo nella finestra: `{email, password}` → `{token, user}`. `already_active` (409), `claim_closed`, `superadmin_cli` (403) |
| POST | `/api/users/:id/password` | Super admin: genera una password nuova, restituita una volta |
| DELETE | `/api/users/:id/password` | Super admin: azzera (account di nuovo "da attivare") |

**File**: `backend/src/localAuth.js`, `backend/src/routes/auth.js`, `backend/src/scripts/set-password.js`, `backend/test/local-auth.test.js`, `src/auth/localSession.js`, `src/auth/LocalLogin.jsx`, più i rami `LOCAL_AUTH` in `src/auth/*` e la colonna Accesso in `src/components/admin/UsersPanel.jsx`.

## Entra ID — Stato

⚠️ **Spento in produzione dal 2026-11-05**: si entra col login locale (sezione sopra). Era live dal 2026-05-17 sul tenant vecchio, che non esiste più. Torna con il **login misto** (sezione sopra) sull'app dedicata del tenant nuovo: tenant `dd29478d-624e-429e-b453-fffc969ac768`, client ID `907bd465-dce5-45df-b0a6-df5151266bc4`, scope `api://907bd465-dce5-45df-b0a6-df5151266bc4/access_as_user`, redirect SPA `https://kanbanops.mauden.com` (mail dell'IT del 2026-11-25). I due ID qui sotto sono quelli del tenant vecchio.

- Tenant Mauden: `3c187334-ba7e-4a38-985e-b9bcf958cb27`
- Client ID: `7e8814ac-13e9-4133-84dc-4673e4773977`
- App registration: SPA + custom API (`api://<client-id>/access_as_user`) + optional claims email/upn + single-tenant
- Flow: MSAL.js (frontend) + JWKS-rsa (backend), accetta sia issuer v1 (`sts.windows.net`) che v2 (`login.microsoftonline.com/.../v2.0`)
- `.env` su `/opt/moby-dick-b4/.env` sulla VM (mai committato)

### Modello permessi

- Chiunque `@mauden` può loggarsi (single-tenant Entra)
- **Auto-register su `/api/me`**: primo login → INSERT in `users` con `display_owner = name dal JWT`, `role = 'viewer'`, `operator_groups = '{}'`. ON CONFLICT DO NOTHING preserva modifiche manuali admin.
- **`role='admin'`** → full access. Crea/modifica/elimina task, subtask e recurring template di qualunque pillar. Reset e gestione utenti restano admin-only sempre.
- **`role='viewer'`** + `operator_groups = '{}'` → solo lettura (default per i nuovi auto-registrati). Frontend mostra badge "Read-only", nasconde Add/Reset/Recurring/Delete.
- **`role='viewer'`** + `operator_groups` non vuoto → operatore di pillar. Read-only ovunque MA può creare/modificare/eliminare task e subtask sui pillar listati. Cumulabile (es. `['Commvault','Cohesity']` = operator su entrambi). Recurring template per ora restano admin-only (vedi iterazione 2 in `HANDOFF.md`). Frontend mostra badge "Operator: Commvault · …".
- **Enforcement backend**: `loadUserContext` middleware (auth.js) carica role + operator_groups in `req.userCtx`. `canWrite(userCtx, group)` decide per ogni mutation. PATCH di un task che cambia gruppo richiede write su **entrambi** vecchio e nuovo (no escalation laterale).
- **`VALID_GROUPS`** in `backend/src/auth.js` è la single source of truth per i nomi dei pillar accettati in `operator_groups`. Da mantenere in sync col CHECK constraint `tasks.group_name` e con `GROUPS` in `src/data.js`.
- **Lista owner dinamica**: `GET /api/users/owners` ritorna gli `display_owner` non-NULL → frontend `OwnersProvider` popola le select. Set `display_owner=NULL` per nascondere un user dal picker senza cancellarlo.

### Admin attualmente registrati (in `migration 004_team_real.sql`)
- `roberto.novara@mauden.com` → "Roberto Novara"
- `amilcare.iacono@mauden.com` → "Amilcare Iacono"
- ~~`alessio.coletta@mauden.com`~~ — refuso, tolto dalla 004 il 2026-10-10; l'account vero è `alessio.colletta@mauden.com` (auto-registrato)
- `marco.fauci@mauden.com` → "Marco Fauci"
- `andrea.craparo@mauden.com` → "Andrea Craparo"

### TODO Auth residui

- [ ] Test E2E con guest @ricoh / B2B (verifica funzionamento con tenant esterno)
- [ ] `AUTH_SETUP.md` con checklist passo-passo (per ri-onboarding o tenant diverso)
