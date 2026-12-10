# Vibe Multiagent 🤖⚡

<p align="center">
  <img src="demo/control-room-demo.gif" alt="Vibe Multiagent Live Control Room" width="100%">
</p>

[![CI](https://github.com/acarducci65-svg/vibe-multiagent-public/actions/workflows/ci.yml/badge.svg)](https://github.com/acarducci65-svg/vibe-multiagent-public/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Claude Code Skill](https://img.shields.io/badge/Claude_Code-skill-d97757?logo=anthropic)](https://docs.anthropic.com/en/docs/claude-code)
[![Antigravity Skill](https://img.shields.io/badge/Antigravity-skill-4285F4?logo=google)](https://github.com/google)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A5_18.0-339933?logo=nodedotjs)](https://nodejs.org)
[![Contributor Covenant](https://img.shields.io/badge/Contributor%20Covenant-2.1-4baaaa.svg)](CODE_OF_CONDUCT.md)

> **Framework e Skill per l'avvio, coordinamento e orchestrazione di progetti di sviluppo multi-agente con Claude Code, Antigravity (AGY) e Codex CLI.**

`vibe_multiagent` è una skill universale per lo sviluppo software assistito da AI, progettata per orchestrare team di agenti di codifica locali in abbonamento (senza costi API a consumo per token). Fornisce una rigida separazione dei ruoli, presidi meccanici di sicurezza (hook), Control Room visiva (`dashboard.html`) e una completa tracciabilità su disco tramite filesystem e Git.

> 💡 **Dogfooding & Trasparenza**: Questo intero framework, la suite di test e i presidi meccanici sono stati ideati, ingegnerizzati e collaudati in modalità multi-agente autonoma dagli stessi agenti AI (**Google Antigravity AGY**, **Claude Code** e **OpenAI Codex CLI**) sotto la costante supervisione e direzione architetturale umana di **Alessandro Carducci** (in pieno rispetto del principio *Human-in-the-Loop* / Direttore).

[English Documentation (Documentazione in Inglese)](README.en.md)

> ⭐ **Ti piace questo framework?** Lascia una stella (*star*) in alto a destra su GitHub: aiuta altri sviluppatori e team a scoprire il progetto!

---

## 📦 Installazione Rapida della Skill

Clona o copia la cartella della skill nel percorso delle skill del tuo ambiente:

### Per Claude Code
```bash
# Linux/macOS
git clone https://github.com/acarducci65-svg/vibe-multiagent-public.git ~/.claude/skills/vibe_multiagent

# Windows (PowerShell)
git clone https://github.com/acarducci65-svg/vibe-multiagent-public.git "$HOME\.claude\skills\vibe_multiagent"
```

### Discovery globale cross-tool (v3.0)
```bash
# Una sola copia letta da Claude Code, Codex e AGY
git clone https://github.com/acarducci65-svg/vibe-multiagent-public.git ~/.agents/skills/vibe-multiagent
```
Per la Control Room come MCP App, registra nel client MCP il server definito in `mcp.json` della skill (`node tools/mcp-control-room.mjs`, con la cartella della skill come working directory).

### Per Antigravity IDE (Supporto Nativo Slash Command `/vibe-multiagent`)
In Antigravity la skill può essere installata come **Plugin globale** (per averla sempre disponibile in tutti i progetti con il comando slash `/vibe-multiagent`) o direttamente nel **singolo workspace**:

```powershell
# Opzione 1 (Consigliata) - Plugin Globale di Antigravity:
New-Item -ItemType Directory -Path "$HOME\.gemini\config\plugins\vibe-multiagent\skills" -Force
git clone https://github.com/acarducci65-svg/vibe-multiagent-public.git "$HOME\.gemini\config\plugins\vibe-multiagent\skills\vibe-multiagent"
Copy-Item "$HOME\.gemini\config\plugins\vibe-multiagent\skills\vibe-multiagent\plugin.json" "$HOME\.gemini\config\plugins\vibe-multiagent\plugin.json"

# Opzione 2 - Nel singolo Workspace di progetto:
git clone https://github.com/acarducci65-svg/vibe-multiagent-public.git .agents/skills/vibe-multiagent
```
*(Dopo l'installazione globale, riavvia Antigravity o ricarica la finestra per indicizzare il comando)*

---

## 🚀 Novità v3.2.0

- **Claude Code**. Claude Mod v4 usa l'API Mod reale di Claude Code `2.1.337`. Il runner applica il profilo tramite `--permission-mode`, `--permission-prompts none`, `--allowedTools` e `--disallowedTools` e carica il Mod con `--plugin-dir`. La telemetria aggrega costi e consumo dagli eventi `result` dei log JSONL.
- **Antigravity (AGY)**. Il runner invia il prompt via stdin con `-p --input-format text`. Gli hook usano `systemMessage` per il promemoria di ruolo in `SessionStart` e per gli avvisi di quota in `PreInvocation`. L'hook `Stop` verifica il punto di ripresa del task attivo e segnala eventuali handover vuoti. `mcp_config.json` registra la Control Room per AGY.
- **Codex**. Il runner aggiunge `--skip-git-repo-check` fuori da Git. L'adapter supporta `codex exec review` in sola lettura e `--ephemeral` per nuovi turni senza sessione persistente. Il [pilot OpenAI DOTS](#openai-dots) importa proposte nella Mailbox locale.
- **Compatibilità di release**. Claude Code `2.1.337+` per il Mod v4 e i nuovi flag, Codex CLI `0.171.0+`, AGY `1.5.24+` (`1.5.28+` per `agy login --status` nel preflight). Il preflight espone anche `--json` e verifica il Mod tramite `claude plugin validate`.

---

## OpenAI DOTS

Dot è un agente *always-on* nel cloud di ChatGPT. Nel pilot di `vibe-multiagent` svolge il ruolo di supervisore asincrono sulle fonti autorizzate e prepara proposte per l'Orchestratore locale. [Presentazione di OpenAI](https://openai.com/index/introducing-dots/)

1. Da una proposta JSON con `schema_version: 1`, `proposal_id`, `project`, `objective`, `acceptance_criteria` e `expires_at` (data ISO con fuso orario), esegui dalla cartella della skill:

   ```text
   node tools/mail-router.mjs import-dot --file <proposta.json> --project <progetto-atteso> --to <orchestratore> --coord <dir-coord>
   node tools/mail-router.mjs route --coord <dir-coord>
   ```

2. Il router controlla il progetto e la scadenza, blocca il replay dello stesso ID nella Mailbox e consegna un messaggio FIPA-lite con atto `propose` e provenienza non attendibile (`trusted: false`). Conserva l'archivio della Mailbox per mantenere la deduplicazione.
3. Prima di procedere, l'Orchestratore locale ricontrolla la scadenza, valuta la proposta e decide se aprire un TASK v2. Il dispatch e l'integrazione seguono la governance locale. Per una sessione Codex derivata da una proposta approvata, passa al runner `--thread-source vibe-dot`. Il flag serve alla tracciabilità e l'autorizzazione resta in capo all'Orchestratore.

### Esempi d'uso

- **Triage notturno di CI e PR**. Per un monorepo web/API, Dot riepiloga i job falliti sulle pull request e propone un task per riprodurre il primo errore al mattino.
- **Monitoraggio di changelog e dipendenze**. Dot segnala una nuova versione di una libreria e propone una verifica di compatibilità con i test da rieseguire.
- **Escalation fuori postazione**. Quando una pipeline di esempio fallisce ripetutamente, Dot può avvisare il responsabile tramite un canale autorizzato e preparare una proposta per la ripresa locale.
- **Quando evitare Dot**. Per un rilascio urgente che richiede accesso a credenziali o log riservati, passa direttamente all'Orchestratore locale e al responsabile del rilascio.

**Compatibilità del pilot**. Con `codex-cli 0.171.0` si usa l'import locale via Mailbox. Il comando interattivo `/dot` richiede una release successiva che lo esponga. Il pilot funziona indipendentemente da quel comando.

---

## Riepilogo storico v3.0.0

- **Runner multi-provider con permessi espliciti**: `--agent claude|codex|agy` e `--profile read-only|workspace-write`. Per Claude il runner scrive un'allowlist scoped in `.claude/settings.local.json`; i flag `--dangerously-*` spariscono dai dispatch ordinari (bypass solo con `--director-override` e un `DIRECTOR_OVERRIDE` firmato in `DECISIONS.md`). Comandi nativi: `claude -p --output-format stream-json --verbose`, `codex exec --json --sandbox <profilo> -` (prompt via stdin), `agy -p --output-format stream-json`.
- **Resume nativo cross-provider**: `--resume` riprende la sessione registrata in `.coord/state/sessions.json`, solo se provider, cwd e profilo coincidono.
- **Preflight CLI** (`tools/preflight.mjs`, anche `--json`): versioni minime (`claude >= 2.1.318`, `codex >= 0.171.0`, `agy >= 1.5.16`), scadenza credenziali, `.gitattributes`, `.agent/` vs `.agents/`, `ELECTRON_RUN_AS_NODE`.
- **Claude Mod v3** (Claude Code `2.1.318+`): gate su `Bash`, `PowerShell` e `PreSkillShellCommand`; checkpoint dopo l'esecuzione riuscita; hook `PreCompact` e `WorktreeCreate` / `WorktreeRemove` (`.coord/state/worktrees.json`).
- **Guardrail AGY 2.0**: `agy-gate.mjs` e `hooks.json` coprono anche `write_file` / `edit_file`.
- **Control Room come MCP App**: `mcp.json` registra il server STDIO `vibe-control-room` (`tools/mcp-control-room.mjs`, zero dipendenze) con la risorsa `ui://vibe-multiagent/control-room.html` e i tool `open_control_room` (pannello `aux_pane` / globale in Antigravity) e `get_fleet_state`. La dashboard aggiunge il pannello **Sessioni Resume & Worktree attivi**.
- **Modelli**: Gemini 4 (`Neon`, `Hydrogen`, `Carbon`, `Orchestrator`, da verificare con `agy models`), Codex `gpt-6.2-sol`, Claude Code `2.1.318+`.
- **Discovery globale cross-tool**: `~/.agents/skills/vibe-multiagent` è letta da Claude Code, Codex e AGY. `.agents/` (plurale) è la convenzione canonica.
- Suite di test a **12 moduli** deterministici 100% offline (`npm test`).

---

## 🎯 Obiettivi Chiave

1. **Multi-Ambiente Flessibile**: Supporto nativo per lavorare dentro **VS Code**, dentro **Antigravity IDE** o da **terminali indipendenti**.
2. **Tre Quote Indipendenti**: Separazione delle risorse tra Anthropic (Claude), Google (AGY/Antigravity) e OpenAI (Codex) per non bloccare lo sviluppo in caso di esaurimento di un singolo fornitore.
3. **Garanzia di Integrazione Intoccabile**: Solo l'**Orchestratore dell'ambiente selezionato** (Claude Code in Ambiente A/C, Antigravity in Ambiente B) valida e porta i task allo stato `INTEGRATO` dopo aver rieseguito personalmente i test e le verifiche.
4. **Presidi Meccanici su Antigravity**: Hook automatici per bloccare comandi distruttivi (`git push`, deploy, migrazioni), checkpoint automatici su disco ad ogni modifica e semaforo di quota preventivo.
5. **Lezioni di Produzione Integrate**: Risoluzione automatica di problemi tipici su Windows (PATH stantio delle CLI, normalizzazione CRLF/LF, conflitti di working tree condivisi).
6. **Control Room Visiva & Streaming in Tempo Reale**: Dashboard HTML5 dark-mode standalone (`dashboard.html`), telemetria di stato (`state.json`) e runner universale (`runner.mjs`) per eliminare l'effetto "scatola nera", monitorando la flotta, i log e l'avanzamento dei task in tempo reale.
7. **Contratti Formali di Governance, Circuit Breaker a 4 Livelli & Mailbox FIPA-lite (v2.1)**: Protocolli TASK v2 e HANDOVER v2 con JSON Schema e validatore deterministico machine-readable (`tools/validate-handover.mjs`), Circuit Breaker a 4 livelli anti-loop (`healthy` → `steering` → `constrained` → `stopped`), Mailbox asincrona FIPA-lite single-writer (`tools/mail-router.mjs`), Memory Graph SVG interattivo offline nella Control Room, registro immutabile del debito tecnico (`FINDINGS.md`), gap analysis a tre mani e security gates rafforzati.

---

## 🏗️ I Tre Ambienti di Sviluppo

Durante la fase di setup iniziale, scegli l'ambiente operativo del progetto:

| # | Ambiente | Sede Operativa | Orchestratore & Integratore | Agenti Collaborativi | Caratteristiche & Presidi |
|---|---|---|---|---|---|
| **A** | **VS Code + Claude Extension** | VS Code | **Claude Code** *(Capocantiere & Integratore)* | Codex CLI, AGY CLI | Ideale se il flusso primario vive nell'estensione Claude di VS Code. |
| **B** | **Antigravity IDE** | Antigravity IDE | **AGY** *(Dispatcher & Integratore)* | Claude CLI, Codex CLI | AGY lancia gli esecutori in background, verifica e integra; presidi attivi via `.agents/hooks.json`. |
| **C** | **Terminali Separati** | Shell indipendenti | **Claude Code** *(Capocantiere & Integratore)* | Codex CLI, AGY CLI | Massimo isolamento visivo, coordinamento rigorosamente asincrono via file. |

---

## 🚀 Come Avviare il Setup

Puoi avviare la procedura di setup in qualsiasi nuovo progetto o repository esistente:

### Su Claude Code
Digita nel terminale o nella chat dell'estensione:
```text
avvia progetto con vibe_multiagent
```
*(o trigger equivalenti: "nuovo progetto multi-agente", "setup multiagente", "configura repo multi-agente")*

### Su Antigravity IDE (AGY)
Nella chat agentica di Antigravity, usa il comando slash nativo:
```text
/vibe-multiagent
```
*(oppure in linguaggio naturale: `avvia setup progetto con vibe-multiagent`)*

L'agente caricherà il protocollo `setup_skill.md` e avvierà immediatamente l'intervista guidata.

---

## 🗣️ Guida Completa all'Intervista di Setup

L'intervista è il cuore della configurazione: raccoglie le decisioni architetturali, stabilisce i confini di sicurezza e mappa i ruoli e le limitazioni di ogni agente prima di creare qualsiasi file.

### Formato delle Domande
- **Domande a dominio chiuso (0, 0-bis, 2, 4, 9)**: Vengono poste con opzioni interattive a scelta multipla / singola (`AskUserQuestion` / `ask_question`).
- **Domande aperte (1, 3, 5, 6, 7, 8, 10)**: Vengono poste a testo libero, una per messaggio, per approfondire le specifiche.

---

### Le 12 Domande dell'Intervista

```text
┌──────────────────────────────────────────────────────────────────────────────────┐
│                             LE 12 DOMANDE DI SETUP                                │
├──────┬──────────────────────┬────────────────────────────────────────────────────┤
│  0   │ Cartella e Git       │ Dove risiede il progetto e se è già inizializzato   │
│0-bis │ Ambiente di Lavoro   │ Scelta tra Ambiente A, Ambiente B o Ambiente C     │
│  1   │ Problema e Valore    │ Problema da risolvere e criterio di successo V1    │
│  2   │ Utenti e Piattaforme │ Target (web, desktop, mobile, CLI) ed esperienza UX│
│  3   │ Dati e Privacy       │ Dati personali/sensibili, confini e GDPR           │
│  4   │ Stack Tecnologico    │ Linguaggi, framework, database, librerie ammesse   │
│  5   │ Entità e Flussi      │ Da 3 a 5 entità cardine e relazioni principali     │
│  6   │ Integrazioni         │ API terze, device, servizi inclusi ed esclusi      │
│  7   │ Architettura e Test  │ Pattern architetturali e strategia di test         │
│  8   │ Rilascio e CI/CD     │ Branching, hosting, deploy e autorizzazioni utente │
│  9   │ Agenti & Fornitori   │ CLI disponibili, quote, fornitore e sostituzioni   │
│  10  │ Prima Milestone      │ Primo sprint, task iniziali e decisioni riservate  │
└──────┴──────────────────────┴────────────────────────────────────────────────────┘
```

#### Dettaglio delle Domande:

1. **Domanda 0 — Cartella & Git**: Identifica il percorso assoluto del progetto e il nome della cartella di coordinamento (default `.coord/`). Se Git non è presente, chiede se inizializzarlo.
2. **Domanda 0-bis — Sede & Orchestrazione**:
   - `Ambiente A`: VS Code con Claude Code capocantiere e integratore.
   - `Ambiente B`: Antigravity IDE con AGY dispatcher e integratore (con presidi hook).
   - `Ambiente C`: Terminali separati con Claude Code capocantiere e integratore.
3. **Domanda 1 — Scopo & Valore**: Qual è il problema da risolvere, per chi, e quale risultato osservabile definisce il successo della prima versione?
4. **Domanda 2 — Utenti & Piattaforme**: Piattaforme target (web, desktop Electron, mobile, CLI) ed esperienza utente prioritaria.
5. **Domanda 3 — Dati & Confini di Privacy**: Presenza di dati sensibili/personali, conservazione locale vs cloud, e vincoli inderogabili di privacy.
6. **Domanda 4 — Stack & Vincoli Tecnologici**: Tecnologie obbligatorie, preferite o vietate (runtime, DB, librerie) e budget di costo.
7. **Domanda 5 — Entità & Flussi**: Le 3-5 entità cardine dell'applicazione e come i dati fluiscono tra esse.
8. **Domanda 6 — Integrazioni**: Quali servizi esterni o file entrano nella prima versione e quali restano esplicitamente fuori.
9. **Domanda 7 — Architettura & Strategia di Test**: Stile architetturale, livello di disaccoppiamento, harness di test e verifiche minime necessarie prima del rilascio.
10. **Domanda 8 — Ciclo di Sviluppo & Deploy**: Politica di branch, pipeline CI/CD, ambienti di staging/produzione e permessi di deploy riservati all'utente.
11. **Domanda 9 — Agenti, Fornitori e Politica di Quota**:
    - Quali CLI sono autenticate (`claude`, `agy`, `codex`).
    - **Fornitore vs Modello**: Valutazione dei confini dati (es. Sonnet eseguito dentro Antigravity passa dall'infrastruttura Google, non Anthropic).
    - Politica di esaurimento: chi subentra a chi, e quale lavoro invece **non** va sostituito ma aspetta il reset.
12. **Domanda 10 — Prima Milestone & Confini Riservati**: Definizione dello Sprint 1, dei task iniziali e delle decisioni che devono rimanere sempre in capo all'utente umano (Direttore).

---

## 🔍 Preflight Tecnico del Sistema

Prima di confermare l'intervista, la skill esegue verifiche diagnostiche sull'ambiente locale:

```text
[Preflight Check]
├── 1. Risoluzione eseguibili CLI (path fisso vs PATH d'ambiente)
├── 2. Rilevamento sessioni terminali contaminate (ELECTRON_RUN_AS_NODE)
├── 3. Verifica configurazione .gitattributes (normalizzazione LF su Windows)
└── 4. (Ambiente B) Verifica integrità hook globali e cartelle .agents/
```

- **Risoluzione PATH Stantio**: Su Windows, se una CLI è stata installata di recente ma non compare nella sessione aperta, la skill verifica i percorsi noti (`%LOCALAPPDATA%\agy\bin`, `%USERPROFILE%\.claude\...`, npm global) evitando falsi allarmi di assenza.
- **Normalizzazione EOL**: Verifica che `.gitattributes` contenga `* text=auto eol=lf` per evitare fallimenti di test dovuti a conversioni CRLF involontarie.

---

## 📝 Proposta, Approvazione e Generazione File

Al termine dell'intervista, l'agente presenta un **documento di sintesi** contenente:
- Ambiente operativo scelto (A, B o C) e ruoli degli agenti.
- Perimetro consentito e vietato per ciascun ruolo.
- Sintesi architetturale e vincoli non negoziabili.
- Elenco dei file che verranno generati.

> **Regola Aurea**: Nessun file viene scritto su disco finché l'utente non fornisce **approvazione esplicita** ("Sì" o modifiche).

### File Generati nel Progetto:
```text
mio-progetto/
├── AGENTS.md                 # Protocollo operativo e vincoli non negoziabili
├── .agents/                  # (Solo Ambiente B - Antigravity IDE)
│   ├── hooks.json            # Hook SessionStart, PreToolUse, PostToolUse, PreInvocation e Stop
│   └── rules/
│       └── multiagent-coordinator.md # Regola permanente di workspace per il Dispatcher/Integratore
└── .coord/                   # Cartella di coordinamento del progetto
    ├── PROJECT.md            # Fonte unica del contesto di business e architettura
    ├── CURRENT_SPRINT.md     # Milestone attiva, checklist closing gate e rischi
    ├── FINDINGS.md           # Registro immutabile debito tecnico e blocker (P0-P3)
    ├── DECISIONS.md          # Registro decisionale progressivo (D-001, D-002, ...)
    ├── DISPATCH.md           # (Ambiente B) Manuale operativo AGY con Runaway Protection
    ├── agents/
    │   ├── verifica-tecnica/agent.md   # Ruolo Codex (se abilitato)
    │   └── verifica-ui/agent.md        # Ruolo AGY (se abilitato)
    ├── tasks/
    │   └── T-001.md          # Specifica del task (TASK v2 con metadati e 4 livelli di verifica)
    ├── handover/             # Report di consegna completati (HANDOVER v2 con matrice invarianti)
    └── scripts/              # Script operativi locali (preflight-audit, smoketest, controller)
```

---

## 🛡️ Presidi Meccanici e Hook di Sicurezza

I divieti e le regole non sono mai affidati alla semplice "memoria" del modello, ma presidiati da script Node.js eseguiti nel ciclo di vita degli agenti:

### 1. Per Antigravity IDE (`.agents/hooks.json`)
- **`agy-gate.mjs` (`PreToolUse`)**:
  - **Deny immediato** per comandi di pubblicazione (`git push`, `npm publish`), comandi remoti non autorizzati (`ssh`, `scp`), comandi distruttivi (`docker compose down`, `rclone delete`), migrazioni database arbitrarie e bypass permessi (`--dangerously-skip-permissions`).
  - **Force Ask** (conferma umana obbligatoria) per modifiche a file infrastrutturali e sensibili (`.env*`, `deploy/**`, `docker-compose*.yml`, configurazioni CI/CD in `.github/`) e cancellazioni fuori perimetro.
- **`agy-checkpoint.mjs` (`PostToolUse`)**: Ad ogni scrittura o modifica di file, scrive automaticamente la riga `- Fatti: <data> — modificati: <file> — ultimo commit: <hash>` nel `Punto di ripresa` del task `IN CORSO`.
- **`agy-quota-banner.mjs`**. Usa `systemMessage` per il promemoria di ruolo in `SessionStart` e per gli avvisi di quota in `PreInvocation` quando pertinenti.
- **Hook `Stop`**. Invoca `agy-gate.mjs --event Stop` per chiedere la continuazione quando manca il punto di ripresa del task attivo o un handover esistente è vuoto.
- **`.agents/rules/multiagent-coordinator.md` (Workspace Rule)**: Regola gerarchica permanente caricata nel system prompt di Antigravity che vieta la modifica diretta del codice applicativo e impone la canalizzazione via task.

### 2. Per Claude Code (`tools/claude-mod/` — Claude Code `2.1.337+`)

Il runner carica Claude Mod v4 a ogni dispatch nativo con `--plugin-dir`. Il Mod registra i gate pre-esecuzione per Bash, PowerShell e i comandi shell delle skill, aggiorna il punto di ripresa dopo le modifiche riuscite e mostra Sprint e task attivo tramite `$.ui.status`.

Per avviare Claude con il Mod dalla cartella della skill:

```bash
claude --plugin-dir ./tools/claude-mod
```

---

## 📋 Contratti Formali di Governance v2.0

La versione 2.0 introduce contratti formali rigorosi che impediscono dichiarazioni superficiali di completamento:

### 1. Contratto TASK v2
- **Metadati di Governance**: Ogni task dichiara esplicitamente `Revisore:`, `Integratore:`, `Sensibile: (Sì/No)`, `Decisione:` e un `Budget esecuzioni: 3`.
- **4 Livelli di Verifica dei Criteri di Accettazione**:
  - `CONFIGURATO`: Ambiente, variabili e dipendenze impostate.
  - `ESEGUITO`: Il codice o comando è stato eseguito.
  - `VERIFICATO`: I test e controlli restituiscono exit code 0 ed evidenze conformi.
  - `COLLAUDATO`: Integrazione end-to-end comprovata e validata.
- **Registro di Integrazione**: Tabella riservata compilata esclusivamente dall'Integratore con comandi rieseguiti, commit git e timbro formale.

### 2. Contratto HANDOVER v2
- **Matrice dei Criteri**: Ogni criterio di accettazione viene esplicitamente referenziato con esito (`✅ Superato`, `⚪ Non applicabile`, `⚠️ Parziale`).
- **Tracciamento Commit Git**: Obbligo di registrare hash commit e branch di lavoro.
- **Sezione Vincolante *"Non eseguito, e perché"***: Vietato omettere deliverable incompleti; ogni deviazione deve recare motivazione e costo.
- **Tabella Invarianti con Hash SHA256**: Verifica crittografica o strutturale sui file core per escludere regressioni silenti.

### 3. Registro Debito & Blocker (`FINDINGS.md`)
- Registro immutabile classificato per severità (`P0 - Bloccante`, `P1 - Alto`, `P2 - Medio`, `P3 - Basso`).
- **Closing Gate della Milestone**: Nessuna milestone può essere chiusa se vi sono P0 aperti o P1 privi di piano di mitigazione approvato dal Direttore.

### 4. Runaway Protection & Anti-Loop
- **Budget Rigido**: Massimo 3 invocazioni per singolo task. Al superamento scatta il blocco a freddo e richiesta di intervento del Direttore.
- **Rilevamento Cicli**: Rileva rimbalzi non convergenti o disaccordi di implementazione.
- **Gap Analysis & Sintesi Triangolare a Tre Mani**: Protocollo strutturato in 3 fasi (Diagnosi indipendente AGY/Claude/Codex -> Sintesi incrociata -> Piano esecutivo unitario) per dirimere problemi complessi o divergenze.

---

## 🔄 Ciclo di Vita del Task e Gestione Quote

```text
       ┌──────────┐
       │  PRONTO  │
       └────┬─────┘
            │  (Assegna proprietario + compila Punto di Ripresa)
            ▼
       ┌──────────┐      (Errore / Quota esaurita)      ┌──────────┐
       │ IN CORSO ├────────────────────────────────────►│ SOSPESO  │
       └────┬─────┘                                     └────┬─────┘
            │                                                │ (Sostituzione o reset)
            │ (Lavoro ultimato + Handover v2 scritto)        │
            ▼                                                │
       ┌────────────┐                                        │
       │ CONSEGNATO │◄───────────────────────────────────────┘
       └────┬───────┘
            │
            ▼
       ┌─────────────┐
       │ IN VERIFICA │ ◄── Review Gate (L'Integratore riesegue test e controlla invarianti)
       └─────┬───────┘
             │  (Verifiche superate + commit registrato)
             ▼
       ┌───────────┐
       │ INTEGRATO │
       └───────────┘
```

### Gestione dell'Esaurimento Quota
Nei file task (`TASK.md`), il costo di sostituzione è suddiviso in due dimensioni distinte:
1. **Costo — Capacità**: Quanto si perde in velocità/qualità delegando a un modello secondario.
2. **Costo — Garanzia**: Quale promessa metodologica decade (es. indipendenza tra chi scrive il codice e chi scrive i test). Se la perdita di garanzia non è accettabile, il task impone:
   ```text
   Agente di ripiego: nessuna sostituzione, attendere il reset
   ```

---

## 🛡️ Lezioni Operative e Robustezza da Progetti Reali

Il protocollo recepisce direttamente le evidenze empiriche maturate sul campo (in progetti complessi e applicazioni reali in produzione):

1. **Verifica su Disco vs Codice di Uscita**:
   - Un agente (es. Codex) può terminare con codice di uscita 1 solo per limite di quota scattato all'ultimo secondo, avendo già completato codice, test e handover al 100%. L'orchestratore **deve sempre verificare `git status` e i file modificati** prima di considerare interrotto un task.
2. **Robustezza per Codex CLI**:
   - **Forzatura Modello (`-m`) e Aggiornamenti**: Specificare `-m <modello>` (es. `-m gpt-6-astra` o `-m gpt-5.6-terra`) e riverificare periodicamente con `codex --version`: i ripieghi temporanei vanno rimossi non appena il CLI si aggiorna.
   - **Autorizzazione Headless**: Il prompt deve esplicitare che l'agente è in modalità non-interattiva per evitare che si fermi in attesa di conferme.
   - **Sandbox e Vitest**: La sandbox di Codex non ha accesso di rete (niente `npm install`) e blocca i sottoprocessi; per eseguire Vitest senza `spawn EPERM`, usare il comando `npx vitest run --configLoader runner <file>`.
3. **Robustezza per AGY CLI**:
   - **Limite sui Comandi Shell Dinamici**: La corrispondenza esatta carattere-per-carattere di `command(...)` rende quasi impossibile pre-autorizzare comandi shell che dipendono da come l'agente li formatta (slash vs backslash, stdout vs file). Usare AGY CLI headless prioritariamente per task con file di input statici già su disco (`read_file`) o verifiche fisse e pre-approvate.
   - **Nomi Modello Reali (`agy models`)**: Verificare sempre i modelli supportati con `agy models` (famiglia Gemini 4: `Neon`, `Hydrogen`, `Carbon`, `Orchestrator`) prima di forzare `--model`.
   - **Divieto di Azioni Fuori Perimetro**: Esplicitare nel prompt il divieto di lanciare suite di test globali o comandi pesanti non pertinenti al task (previene timeout).
   - **Permessi Esatti**: Pre-autorizzare in anticipo le verifiche in `settings.json`.
   - **Handover Obbligatorio**: Impone che la scrittura dell'handover sia l'ultima tool call prima di chiudere la sessione headless.
   - **Diagnosi via Transcript (Confermata sul campo)**: In caso di blocco senza indizio (`"jetski: no output produced"`), la lettura di `transcript.jsonl` nel blocco `PLANNER_RESPONSE` individua il comando negato in 1 minuto.
4. **Coordinamento Git nel Working Tree Condiviso**:
   - Mentre un esecutore delegato lavora nel working tree, l'Integratore **non esegue comandi Git in scrittura** (`commit`, `add`, `switch`, `merge`), neppure su altri file (previene conflitti su `index.lock`).
   - L'Integratore posiziona il repository sul ramo target e l'esecutore lavora solo sui file senza toccare Git.
5. **Disciplina delle Fonti Primarie (Divieto di Parafrasi)**:
   - Nessun agente deve trasformare parafrasi o riassunti di handover precedenti in regole: si verifica sempre la fonte primaria.
   - I task devono esporre parametri, liste e dati in modo esplicito e confrontabile per rendere visibili eventuali incongruenze prima della scrittura del codice.
6. **Riverifica dei Ripieghi Tecnici**:
   - Ogni decisione in `DECISIONS.md` che introduce un ripiego temporaneo deve recare una data o condizione di riverifica per non trascinare workaround superati.
7. **Resilienza Filesystem Windows / OneDrive**:
   - Gestione dei lock concorrenti temporanei su `.git/` con retry automatico.

---

## 🎮 Control Room Visiva & Log Streaming (`.coord/dashboard.html`)

Nelle sessioni con molteplici agenti esecutori (Codex, AGY CLI, Claude Code), l'attività in background può apparire come una "scatola nera". `vibe_multiagent` risolve alla radice il problema fornendo una **Control Room interattiva locale**:

- **Dashboard Standalone HTML5**: memorizzata in `{{DIR_COORD}}/dashboard.html`, funziona interamente offline senza dipendenze npm esterne né CDN.
- **Flotta Agenti in Tempo Reale**: monitora con schede animate chi sta lavorando, quale agente è attivo (`Claude Code`, `Codex CLI`, `Antigravity AGY`) e su quale task.
- **Terminale di Streaming Log**: incanalato da `tools/runner.mjs`, permette di selezionare le schede dei task per leggere lo streaming in tempo reale di stdout/stderr con opzione di auto-scrolling.
- **Mini-Kanban dello Sprint**: visualizza l'avanzamento dei task (`PRONTO`, `IN CORSO`, `CONSEGNATO`, `INTEGRATO`, `SOSPESO`), i file riservati toccati e l'ultimo passo completato.
- **Indicatori di Quota & Fornitori**: cruscotto visuale per monitorare i limiti a 5 ore e a 7 giorni.
- **Memory Graph Relazionale SVG (v2.1)**: mappa visiva interattiva renderizzata offline al 100% (zero CDN, zero librerie esterne) per esplorare in tempo reale le relazioni tra decisioni (`DECISIONS.md`), findings (`FINDINGS.md`), milestone e task.
- **Badge Dinamico del Circuit Breaker (v2.1)**: monitoraggio visuale in tempo reale dello stato operativo degli agenti (`healthy`, `steering`, `constrained`, `tripped`).
- **Pannello Mailbox Integrato (v2.1)**: cruscotto per ispezionare messaggi FIPA-lite, notifiche e code di recapito della flotta.

### Come Aprire la Dashboard:
- **In VS Code**: clic destro su `.coord/dashboard.html` -> *Open with Live Server*, oppure `Ctrl+Shift+P` -> `Simple Browser: Show`.
- **In Antigravity IDE**: apri il file nella finestra di anteprima interna o nel browser predefinito.
- **Da Terminale**: `npx serve .coord` o doppio clic sul file (supporta Drag & Drop di `state.json` in caso di policy restrittive `file://`).

---

## 🔒 Privacy, Sicurezza e Note Legali

### 1. Modello di Sicurezza e Privacy dei Dati
- **Nessuna Telemetria Nascosta & Elaborazione Locale**: `vibe_multiagent` non raccoglie dati, non invia log o codice a server terzi proprietari. L'intero framework vive ed è eseguito **sul filesystem locale**. Lo script opzionale `tools/quota-anthropic.mjs` è **disabilitato di default**; solo se attivato esplicitamente con `VIBE_ANTHROPIC_QUOTA=1`, interroga l'endpoint `api.anthropic.com` con il token locale per verificare la quota token residua. Nessun codice, conversazione o dato di progetto viene mai trasmesso. Per maggiori dettagli, consulta [SECURITY.md](SECURITY.md).
- **Nessun Segreto nel Repository**: Il codice e i template non contengono credenziali, password o chiavi API.
- **Confini Dati Fornitore**: La Domanda 9 dell'intervista distingue esplicitamente tra *modello* e *fornitore*, assicurando che dati aziendali riservati non vengano instradati su canali cloud non approvati.

### 2. Disclaimer sui Marchi Registrati (Trademarks)
- **Anthropic®**, **Claude®** e **Claude Code®** sono marchi registrati di Anthropic PBC.
- **OpenAI®**, **ChatGPT®** e **Codex®** sono marchi registrati di OpenAI, Inc.
- **Google®** e **Antigravity®** sono marchi registrati di Google LLC.
- **Microsoft®**, **Windows®** e **Visual Studio Code / VS Code®** sono marchi registrati di Microsoft Corporation.

*`vibe_multiagent` è un progetto open-source indipendente sviluppato dalla community e non è affiliato, approvato, sponsorizzato o supportato ufficialmente da Anthropic, Google, OpenAI o Microsoft.*

### 3. Limitazione di Responsabilità
Il software viene fornito "così com'è" (*AS IS*), senza garanzie di alcun tipo, espresse o implicite. L'utente finale mantiene il pieno controllo e la responsabilità delle azioni, dei comandi shell eseguiti dalle CLI orchestrate e delle modifiche apportate ai propri repository.

---

## 🧪 Esecuzione dei Test Unitari dei Tool

Per verificare l'intera suite di strumenti meccanici e telemetrici multipiattaforma in un solo comando:
```bash
npm test
```

Oppure per eseguire i singoli moduli di test (tutti deterministici e 100% offline):
```bash
node tools/test/agy-gate.test.mjs
node tools/test/agy-checkpoint.test.mjs
node tools/test/quota-anthropic.test.mjs
node tools/test/agy-quota-banner.test.mjs
node tools/test/telemetry.test.mjs
node tools/test/runner.test.mjs
node tools/test/dashboard.test.mjs
node tools/test/claude-mod.test.mjs
node tools/test/mail-router.test.mjs
node tools/test/validate-handover.test.mjs
```

---

## 📂 Struttura del Repository

```text
vibe-multiagent/
├── .github/
│   └── workflows/
│       └── ci.yml                # CI multipiattaforma (Ubuntu, Windows, macOS)
├── .gitattributes                # Normalizzazione LF cross-platform
├── .gitignore                    # Esclusioni per file volatili e telemetria
├── package.json                  # Definizione pacchetto (v3.0.0) e script npm test
├── plugin.json                   # Manifest plugin per Antigravity IDE (v3.0.0)
├── mcp.json                      # Registrazione server MCP App vibe-control-room (v3.0)
├── LICENSE                       # Licenza MIT (Alessandro Carducci)
├── SECURITY.md                   # Policy di sicurezza e trasparenza quote
├── CONTRIBUTING.md               # Guida per contributori esterni
├── CODE_OF_CONDUCT.md            # Codice di condotta Contributor Covenant
├── README.md                     # Documentazione principale in italiano (v3.0.0)
├── README.en.md                  # Documentazione internazionale in inglese (v3.0.0)
├── SKILL.md                      # Entry point principale per Claude Code (v3.0)
├── setup_skill.md                # Protocollo completo di intervista e setup (v3.0)
├── templates/                    # Template per i file di progetto
│   ├── AGENTS.md.template
│   ├── AGENT_ROLE.md.template
│   ├── CURRENT_SPRINT.md.template # Milestone con checklist closing gate
│   ├── dashboard.html.template   # Control Room visiva interattiva (dark mode con Memory Graph SVG)
│   ├── DECISIONS.md.template
│   ├── DISPATCH.md.template      # Guida operativa Dispatcher AGY con Circuit Breaker a 4 livelli
│   ├── FINDINGS.md.template      # Registro immutabile debito tecnico e blocker (P0-P3)
│   ├── HANDOVER.md.template      # HANDOVER v2 con matrice invarianti SHA256 e schema JSON
│   ├── hooks.json.template       # Configurazione hook Antigravity (Ambiente B)
│   ├── multiagent-rule.md.template # Regola permanente di workspace Antigravity (Ambiente B)
│   ├── PROJECT.md.template
│   ├── TASK.md.template          # TASK v2 con 4 livelli di verifica e metadati
│   └── scripts/                  # Template per script di automazione e diagnostica locale
│       ├── preflight-audit.py.template     # Audit rapido ambiente, file e consistenza Git
│       ├── smoketest.ps1.template          # Smoke test PowerShell rapido per Windows
│       └── service-controller.bat.template # Controller batch per gestione processi background
└── tools/                        # Script per hook Antigravity, Claude Mod, runner, mailbox & validatori
    ├── claude-mod/               # In-process Claude Mod v4 (Claude Code 2.1.337+)
    │   ├── .claude-plugin/plugin.json
    │   └── hooks/
    │       ├── hooks.json
    │       └── register.js       # tool.call interceptor, checkpointing & status bar
    ├── agy-gate.mjs              # Guardrail PreToolUse con blocco comandi remoti e file sensibili
    ├── agy-checkpoint.mjs        # Checkpoint PostToolUse dei fatti su disco
    ├── agy-quota-banner.mjs      # Promemoria SessionStart e avvisi quota PreInvocation
    ├── quota-anthropic.mjs       # Sensore quota Claude (opt-in VIBE_ANTHROPIC_QUOTA=1)
    ├── runner.mjs                # Runner multi-provider: profili, resume, Circuit Breaker a 4 livelli, worktree
    ├── preflight.mjs             # Preflight CLI e workspace (v3.0)
    ├── mcp-control-room.mjs      # Server MCP App della Control Room (v3.0)
    ├── mail-router.mjs           # Router messaggistica FIPA-lite e concorrenza single-writer
    ├── validate-handover.mjs     # Validatore deterministico offline per HANDOVER v2
    ├── schemas/                  # Schema JSON formali machine-readable
    │   └── handover-v2.schema.json
    ├── telemetry.mjs             # Motore di telemetria con ID canonici, mailbox e stato breaker
    └── test/                     # Suite di test automatizzati (10 suite, 100% GREEN)
        ├── claude-mod.test.mjs
        ├── agy-gate.test.mjs
        ├── agy-checkpoint.test.mjs
        ├── agy-quota-banner.test.mjs
        ├── quota-anthropic.test.mjs
        ├── runner.test.mjs
        ├── telemetry.test.mjs
        ├── dashboard.test.mjs
        ├── mail-router.test.mjs
        └── validate-handover.test.mjs
```

---

## 🤝 Community, Contributi e Codice di Condotta

Accogliamo con favore contributi, issue e idee da parte della community:
- Consulta la [Guida per i Contributori](CONTRIBUTING.md) per comprendere il flusso di lavoro e le regole di sviluppo (standard zero-dipendenze, test deterministici e igiene privacy).
- Per garantire un ambiente aperto, inclusivo e privo di molestie, la partecipazione al progetto è regolata dal nostro [Codice di Condotta](CODE_OF_CONDUCT.md) (adattato dal Contributor Covenant v2.1).
- Per approfondire il modello di sicurezza o segnalare vulnerabilità, fai riferimento alla nostra [Policy di Sicurezza](SECURITY.md).

---

## 📄 Licenza

Distribuito sotto licenza **MIT** © 2026 Alessandro Carducci. Consulta il file [LICENSE](LICENSE) per maggiori dettagli.
