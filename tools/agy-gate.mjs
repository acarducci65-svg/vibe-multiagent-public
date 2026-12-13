#!/usr/bin/env node
// Hook PreToolUse / PostToolUse / Stop di Antigravity: guardrail meccanico per agenti cooperativi.
// - PreToolUse: previene disattenzioni del modello (push, deploy, migrazioni non autorizzate, o self-coding non autorizzato).
// - PostToolUse: redige automaticamente token/segreti comuni dall'output dei tool tramite overwriteResult (AGY 2.0), lasciando intatti gli output normali.
// - Stop: verifica stato minimo del task IN CORSO con guardia anti-loop su continuationActive.
// NOTA DI SICUREZZA: è un presidio per mantenere il protocollo di cantiere ordinato,
// non un perimetro impenetrabile di sandbox contro codice malevolo intenzionale.
import { resolve, normalize, join, isAbsolute } from "node:path";
import { existsSync, readFileSync, readdirSync } from "node:fs";

let grezzo = "";
for await (const c of process.stdin) grezzo += c;
const esci = (decision, reason) => { process.stdout.write(JSON.stringify({ decision, reason })); process.exit(0); };

const idxEvent = process.argv.indexOf("--event");
const cliEvent = idxEvent !== -1
  ? (process.argv[idxEvent + 1] ?? "")
  : (process.argv.includes("--stop") ? "Stop" : (process.argv.includes("--post-tool-use") ? "PostToolUse" : ""));
const isCliStop = /^stop$/i.test(String(cliEvent).trim());
const isCliPostToolUse = /^post[-_]?tool[-_]?use$/i.test(String(cliEvent).trim());
const idxCoord = process.argv.indexOf("--coord");
const cliCoord = idxCoord !== -1 && process.argv[idxCoord + 1] ? process.argv[idxCoord + 1].trim() : "";

let p;
try {
  p = JSON.parse(grezzo);
} catch {
  if (isCliStop) {
    esci("allow", "");
  }
  if (isCliPostToolUse) {
    process.stdout.write("{}");
    process.exit(0);
  }
  // S-2 fix: fail-closed per preservare la sicurezza meccanica contro payload corrotti o anomalie di input
  esci("deny", "Guardrail Antigravity: input JSON non valido o mancante. Richiesta bloccata in sicurezza (fail-closed).");
}

function estraiWsRoots(payload) {
  const raw = Array.isArray(payload?.workspacePaths) && payload.workspacePaths.length > 0
    ? payload.workspacePaths
    : (typeof payload?.cwd === "string" && payload.cwd.trim() ? [payload.cwd.trim()] : []);
  return {
    rawWorkspacePaths: raw,
    wsRoots: raw.map((x) => String(x).replace(/\\/g, "/").replace(/\/+$/, "")),
  };
}

function valoreCompilato(raw) {
  const v = String(raw ?? "").trim();
  if (!v) return false;
  if (/^\{\{.*\}\}$/.test(v)) return false;
  if (/^\([^)]*\)$/.test(v)) return false;
  if (/^[-—]+$/.test(v) || /^(?:n\/?d|tbd|todo)$/i.test(v)) return false;
  return true;
}

function trovaDirCoord(roots, coordOpt) {
  for (const r of roots) {
    const candidati = [
      coordOpt ? (isAbsolute(coordOpt) ? coordOpt : resolve(r, coordOpt)) : null,
      process.env.DIR_COORD ? (isAbsolute(process.env.DIR_COORD) ? process.env.DIR_COORD : resolve(r, process.env.DIR_COORD)) : null,
      resolve(r, ".coord"),
      resolve(r, ".claude", "agents"),
    ].filter(Boolean);
    for (const c of candidati) {
      if (existsSync(join(c, "tasks"))) return c;
    }
  }
  return null;
}

function valutaStopHook(payload, roots, coordOpt) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    esci("allow", "");
  }
  // Guardia anti-loop obbligatoria: non bloccare mai se una continuazione da hook Stop è già attiva.
  if (payload.continuationActive === true) {
    esci("allow", "");
  }
  // Non forzare continuazioni su errori, cancellazione utente, limiti raggiunti o task background attivi.
  if (typeof payload.error === "string" && payload.error.trim() !== "") {
    esci("allow", "");
  }
  const termReason = typeof payload.terminationReason === "string" ? payload.terminationReason.trim() : "";
  if (termReason && termReason !== "NO_TOOL_CALL") {
    esci("allow", "");
  }
  if (payload.fullyIdle === false) {
    esci("allow", "");
  }

  const coordDir = trovaDirCoord(roots, coordOpt);
  if (!coordDir) {
    esci("allow", "");
  }
  const dirTasks = join(coordDir, "tasks");
  const dirHandover = join(coordDir, "handover");

  let files = [];
  try {
    files = readdirSync(dirTasks).filter((f) => f.endsWith(".md")).sort();
  } catch {
    esci("allow", "");
  }

  const idAttivo = process.env.TASK_ATTIVO?.replace(/[^a-zA-Z0-9_-]/g, "") || "";
  const inCorso = [];
  for (const f of files) {
    const fullPath = join(dirTasks, f);
    let content = "";
    try {
      content = readFileSync(fullPath, "utf8");
    } catch {
      continue;
    }
    if (/^[ \t*-]*\*{0,2}Stato\*{0,2}\s*:\s*IN CORSO\b/im.test(content)) {
      const stem = f.replace(/\.md$/i, "");
      const canonical = stem.match(/^([A-Za-z]+-\d+)/)?.[1] ?? stem;
      inCorso.push({ file: f, fullPath, stem, taskId: canonical, content });
    }
  }

  if (inCorso.length === 0) {
    esci("allow", "");
  }

  const selezionati = idAttivo
    ? inCorso.filter((t) => t.stem === idAttivo || t.taskId === idAttivo || t.stem.startsWith(`${idAttivo}-`))
    : [];
  const daVerificare = selezionati.length > 0 ? selezionati : inCorso;

  for (const t of daVerificare) {
    const mStoPer = t.content.match(/^[ \t*-]*\*{0,2}Sto per\*{0,2}\s*:\s*(.*)$/im);
    const mFatti = t.content.match(/^[ \t*-]*\*{0,2}Fatti\*{0,2}\s*:\s*(.*)$/im);
    const haPuntoRipresa = valoreCompilato(mStoPer?.[1]) || valoreCompilato(mFatti?.[1]);
    if (!haPuntoRipresa) {
      esci(
        "continue",
        `Verifica Stop protocollo multi-agente: il task ${t.taskId} è ancora IN CORSO senza Punto di ripresa compilato (Sto per: o Fatti:). Aggiorna il Punto di ripresa in tasks/${t.file} oppure aggiorna lo stato del task prima di chiudere il turno.`
      );
    }

    const candidatiHandover = Array.from(new Set([`${t.stem}.md`, `${t.taskId}.md`]));
    for (const hName of candidatiHandover) {
      const hPath = join(dirHandover, hName);
      if (existsSync(hPath)) {
        try {
          const hContent = readFileSync(hPath, "utf8");
          if (hContent.trim() === "") {
            esci(
              "continue",
              `Verifica Stop protocollo multi-agente: l'handover handover/${hName} per il task ${t.taskId} è vuoto. Completa il documento di handover prima di chiudere il turno.`
            );
          }
        } catch {}
      }
    }
  }

  esci("allow", "");
}

const PATTERN_SEGRETI = [
  [/-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----[\s\S]*?-----END (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/g, "[REDACTED:PRIVATE_KEY]"],
  [/(?<![A-Za-z0-9_-])sk-ant-[A-Za-z0-9_-]{8,}/g, "[REDACTED:ANTHROPIC_KEY]"],
  [/(?<![A-Za-z0-9_-])sk-(?:proj-|svcacct-|live-|test-)?[A-Za-z0-9_-]{12,}/g, "[REDACTED:OPENAI_KEY]"],
  [/(?<![A-Za-z0-9_-])(?:gh[pousr]_[A-Za-z0-9]{12,}|github_pat_[A-Za-z0-9_]{16,})/g, "[REDACTED:GITHUB_TOKEN]"],
  [/(?<![A-Za-z0-9_-])AIza[0-9A-Za-z_-]{16,}/g, "[REDACTED:GOOGLE_API_KEY]"],
  [/(?<![A-Za-z0-9_-])AKIA[0-9A-Z]{16}(?![A-Za-z0-9_-])/g, "[REDACTED:AWS_ACCESS_KEY]"],
  [/(?<![A-Za-z0-9_-])xox[baprs]-[0-9A-Za-z-]{10,}/g, "[REDACTED:SLACK_TOKEN]"],
  [/\b(Bearer[ \t]+)(?!\[REDACTED\b)[A-Za-z0-9._~+/=-]{12,}/gi, "$1[REDACTED:BEARER_TOKEN]"],
];

function redigiSegreti(testo) {
  if (typeof testo !== "string" || testo.length === 0) {
    return { redatto: false, testo: "" };
  }
  let corrente = testo;
  for (const [re, sostituzione] of PATTERN_SEGRETI) {
    corrente = corrente.replace(re, sostituzione);
  }
  return { redatto: corrente !== testo, testo: corrente };
}

function estraiStringaDaValore(val) {
  if (typeof val === "string") return val;
  if (!val || typeof val !== "object") return "";
  if (typeof val.output === "string" && val.output.length > 0) return val.output;
  if (typeof val.stdout === "string" || typeof val.stderr === "string") {
    const parti = [];
    if (typeof val.stdout === "string" && val.stdout.length > 0) parti.push(val.stdout);
    if (typeof val.stderr === "string" && val.stderr.length > 0) parti.push(val.stderr);
    if (parti.length > 0) return parti.join("\n");
  }
  if (typeof val.content === "string" && val.content.length > 0) return val.content;
  if (typeof val.text === "string" && val.text.length > 0) return val.text;
  if (typeof val.result === "string" && val.result.length > 0) return val.result;
  if (typeof val.error === "string" && val.error.length > 0) return val.error;
  try {
    return JSON.stringify(val);
  } catch {
    return "";
  }
}

function estraiTestoOutputTool(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return "";
  const candidati = [
    payload.toolResult,
    payload.result,
    payload.output,
    payload.toolResponse,
    payload.response,
    payload.toolOutput,
  ];
  for (const val of candidati) {
    const estratto = estraiStringaDaValore(val);
    if (estratto.length > 0) return estratto;
  }
  if (typeof payload.stdout === "string" || typeof payload.stderr === "string") {
    const parti = [];
    if (typeof payload.stdout === "string" && payload.stdout.length > 0) parti.push(payload.stdout);
    if (typeof payload.stderr === "string" && payload.stderr.length > 0) parti.push(payload.stderr);
    if (parti.length > 0) return parti.join("\n");
  }
  if (typeof payload.error === "string" && payload.error.length > 0) {
    return payload.error;
  }
  return "";
}

function valutaPostToolUseHook(payload) {
  const testo = estraiTestoOutputTool(payload);
  const esito = redigiSegreti(testo);
  if (esito.redatto) {
    process.stdout.write(JSON.stringify({ overwriteResult: esito.testo }));
    process.exit(0);
  }
  if (typeof payload?.error === "string" && payload.error.length > 0 && payload.error !== testo) {
    const esitoErrore = redigiSegreti(payload.error);
    if (esitoErrore.redatto) {
      const combinato = testo ? `${testo}\n${esitoErrore.testo}` : esitoErrore.testo;
      process.stdout.write(JSON.stringify({ overwriteResult: combinato }));
      process.exit(0);
    }
  }
  process.stdout.write("{}");
  process.exit(0);
}

const isObjPayload = p !== null && typeof p === "object" && !Array.isArray(p);
const hookEventName = isObjPayload ? String(p.hookEventName ?? "").trim() : "";
const isPostToolUseEvent = isCliPostToolUse || /^post[-_]?tool[-_]?use$/i.test(hookEventName);

if (isPostToolUseEvent) {
  valutaPostToolUseHook(p);
}

const isStopEvent = isCliStop || (
  isObjPayload && (
    /^stop$/i.test(hookEventName) ||
    (!("toolCall" in p) && (typeof p.continuationActive === "boolean" || typeof p.terminationReason === "string"))
  )
);

if (isStopEvent) {
  const { wsRoots: stopWsRoots } = estraiWsRoots(p);
  valutaStopHook(p, stopWsRoots, cliCoord);
}

// S-2: anche un JSON sintatticamente valido ma non conforme (null, array, scalare, toolCall assente) è input malformato
if (!isObjPayload || p.toolCall === null || typeof p.toolCall !== "object" || Array.isArray(p.toolCall)) {
  esci("deny", "Guardrail Antigravity: payload non conforme (toolCall mancante o non valido). Richiesta bloccata in sicurezza (fail-closed).");
}
const nome = p?.toolCall?.name ?? "";

// Fallback su p.cwd (payload hook AGY 2.0) quando workspacePaths è assente o vuoto
const { rawWorkspacePaths, wsRoots } = estraiWsRoots(p);

function haOverrideDirettore(roots, extraMarkers = []) {
  const markers = ["AGY_DIRECT_EDIT", "EMERGENCY_OVERRIDE", ...extraMarkers];
  for (const r of roots) {
    for (const marker of markers) {
      if (existsSync(resolve(r, ".coord", marker))) return true;
    }
  }
  return false;
}

function rimuoviCommentiPython(source) {
  let out = "";
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (ch === "'" || ch === '"') {
      const triple = source.slice(i, i + 3) === ch.repeat(3);
      const delim = triple ? ch.repeat(3) : ch;
      out += delim;
      i += delim.length;
      while (i < source.length) {
        if (!triple && source[i] === "\\" && i + 1 < source.length) {
          out += source.slice(i, i + 2);
          i += 2;
          continue;
        }
        if (source.slice(i, i + delim.length) === delim) {
          out += delim;
          i += delim.length;
          break;
        }
        out += source[i++];
      }
    } else if (ch === "#") {
      while (i < source.length && source[i] !== "\n") i++;
    } else {
      out += source[i++];
    }
  }
  return out;
}

function estraiChiamateFunzione(source, fnName) {
  const calls = [];
  const re = new RegExp(`(?<![.\\w])${fnName}\\s*\\(`, "g");
  let match;
  while ((match = re.exec(source)) !== null) {
    let i = re.lastIndex;
    let depth = 1;
    const start = i;
    while (i < source.length && depth > 0) {
      const ch = source[i];
      if (ch === "'" || ch === '"') {
        const triple = source.slice(i, i + 3) === ch.repeat(3);
        const delim = triple ? ch.repeat(3) : ch;
        i += delim.length;
        while (i < source.length) {
          if (!triple && source[i] === "\\" && i + 1 < source.length) {
            i += 2;
            continue;
          }
          if (source.slice(i, i + delim.length) === delim) {
            i += delim.length;
            break;
          }
          i++;
        }
      } else {
        if (ch === "(") depth++;
        else if (ch === ")") depth--;
        i++;
      }
    }
    calls.push(source.slice(start, depth === 0 ? i - 1 : i));
  }
  return calls;
}

const TOOL_SOLA_LETTURA = new Set([
  "read_file",
  "view_file",
  "view_file_outline",
  "view_code_item",
  "find_by_name",
  "grep_search",
  "list_dir",
  "list_resources",
  "read_resource",
  "search_web",
]);

// 1. Intercettazione modifiche file sorgente (No Self-Coding senza autorizzazione del Direttore)
// Antigravity 2.0 introduce write_file / edit_file (args.Path); i nomi legacy restano supportati.
const STRUMENTI_SCRITTURA = new Set([
  "write_file",
  "edit_file",
  "write_to_file",
  "replace_file_content",
  "multi_replace_file_content",
]);

if (STRUMENTI_SCRITTURA.has(nome)) {
  const targetFile = p?.toolCall?.args?.Path ?? p?.toolCall?.args?.path ?? p?.toolCall?.args?.TargetFile ?? p?.toolCall?.args?.targetFile ?? "";
  if (targetFile) {
    const normTarget = String(targetFile).replace(/\\/g, "/");

    // Permesso libero per coordinamento, regole agenti ed editor config (esclusi file di workflow CI/CD come .github)
    if (/(?:^|\/)\.coord(?:\/|$)/i.test(normTarget) ||
        /(?:^|\/)\.agents?(?:\/|$)/i.test(normTarget) ||
        /(?:^|\/)\.gemini(?:\/|$)/i.test(normTarget) ||
        /(?:^|\/)\.vscode(?:\/|$)/i.test(normTarget)) {
      esci("allow", "");
    }

    // Risoluzione del percorso relativo rispetto al workspace root
    let relPath = "";
    let foundWs = "";

    for (const r of wsRoots) {
      if (normTarget.toLowerCase() === r.toLowerCase()) {
        relPath = "";
        foundWs = r;
        break;
      }
      if (normTarget.toLowerCase().startsWith(r.toLowerCase() + "/")) {
        relPath = normTarget.slice(r.length + 1);
        foundWs = r;
        break;
      }
    }

    if (!relPath && !foundWs) {
      // Se non corrisponde a un workspace noto, isola la parte relativa
      relPath = normTarget.replace(/^[a-zA-Z]:\//, "").replace(/^\/+/, "");
    }

    // File sensibili di ambiente, deploy, CI/CD: richiedono SEMPRE conferma
    const isSensitive = /(?:^|\/)(\.env.*|docker-compose.*\.ya?ml|deploy\/.*|\.github\/.*)$/i.test(relPath);
    if (isSensitive) {
      esci("force_ask", `ATTENZIONE PROTOCOLLO MULTI-AGENTE: Antigravity sta modificando un file sensibile di configurazione/ambiente/CI (${relPath}). Conferma solo se autorizzato esplicitamente dal Direttore.`);
    }

    // File di documentazione o configurazione ordinaria nella root del progetto: consentiti liberamente
    const isRootFile = !relPath.includes("/");
    const isDocOrConfig = /\.(md|markdown|txt|json|ya?ml|toml|ini)$/i.test(relPath) &&
      !/^(src|lib|components|app|test|pages|server|routes|models|controllers)[\\/]/i.test(relPath);

    if (isRootFile || isDocOrConfig) {
      esci("allow", "");
    }

    // Se è un file sorgente applicativo, controlla se è presente un marker di override del Direttore
    if (haOverrideDirettore(wsRoots)) {
      esci("allow", "");
    }

    const pathMostrato = relPath || normTarget;
    esci("force_ask", `ATTENZIONE PROTOCOLLO MULTI-AGENTE: Antigravity sta modificando direttamente il file sorgente (${pathMostrato}) invece di delegare il task a Claude Code o Codex CLI. Conferma SOLO se hai esplicitamente autorizzato l'intervento diretto di AGY per blocchi temporanei o quote esaurite di Claude o Codex.`);
  }
  esci("allow", "");
}

// 2. Intercettazione run_workflow: consente solo workflow read-only senza workspace="inherit", salvo override del Direttore
if (nome === "run_workflow") {
  if (haOverrideDirettore(wsRoots)) {
    esci("allow", "");
  }
  const args = p?.toolCall?.args ?? {};
  const explicitWs = String(args.workspace ?? args.Workspace ?? args?.Args?.workspace ?? "").trim().toLowerCase();
  if (explicitWs === "inherit") {
    esci("force_ask", "ATTENZIONE PROTOCOLLO MULTI-AGENTE: run_workflow usa workspace=\"inherit\" sul working tree condiviso. Conferma SOLO se autorizzato esplicitamente dal Direttore.");
  }

  let source = "";
  const inlineScript = args.Script ?? args.script ?? "";
  const scriptPath = args.ScriptPath ?? args.scriptPath ?? "";
  if (typeof inlineScript === "string" && inlineScript.trim()) {
    source = inlineScript;
  } else if (typeof scriptPath === "string" && scriptPath.trim()) {
    const baseDir = (typeof args.Cwd === "string" && args.Cwd.trim()) || wsRoots[0] || process.cwd();
    const resolvedPath = resolve(baseDir, scriptPath.trim());
    try {
      source = readFileSync(resolvedPath, "utf8");
    } catch {
      esci("force_ask", `ATTENZIONE PROTOCOLLO MULTI-AGENTE: impossibile ispezionare lo script di run_workflow (${scriptPath}) per verificare che sia read-only. Conferma SOLO se autorizzato dal Direttore.`);
    }
  } else {
    esci("force_ask", "ATTENZIONE PROTOCOLLO MULTI-AGENTE: run_workflow invocato senza Script/ScriptPath ispezionabile. Conferma SOLO se autorizzato dal Direttore.");
  }

  const cleaned = rimuoviCommentiPython(source);

  if (/\bworkspace\s*=\s*["']inherit["']/i.test(cleaned)) {
    esci("force_ask", "ATTENZIONE PROTOCOLLO MULTI-AGENTE: lo script run_workflow specifica workspace=\"inherit\" sul workspace condiviso. Conferma SOLO se autorizzato dal Direttore.");
  }

  const agentCalls = estraiChiamateFunzione(cleaned, "agent");
  for (const callArgs of agentCalls) {
    const isReadOnlyAgent = /\btype_name\s*=\s*["']research["']/i.test(callArgs);
    if (!isReadOnlyAgent) {
      esci("force_ask", "ATTENZIONE PROTOCOLLO MULTI-AGENTE: run_workflow avvia agent() non read-only (senza type_name=\"research\"), rischiando self-coding sul workspace. Conferma SOLO se autorizzato dal Direttore.");
    }
  }

  const toolCalls = estraiChiamateFunzione(cleaned, "call_tool");
  for (const callArgs of toolCalls) {
    const m = callArgs.match(/^\s*["']([a-zA-Z0-9_.-]+)["']/);
    const toolName = m ? m[1] : "";
    if (!toolName || !TOOL_SOLA_LETTURA.has(toolName)) {
      esci("force_ask", `ATTENZIONE PROTOCOLLO MULTI-AGENTE: run_workflow invoca call_tool(${toolName || "dinamico"}) non read-only. Conferma SOLO se autorizzato dal Direttore.`);
    }
  }

  if (/(?:\b(?:subprocess|os\.system|os\.popen|shutil\.(?:rmtree|move|copy|copy2|copytree)|open\s*\([^)]*,\s*["'][^"']*[wax+])|\.write_(?:text|bytes)\s*\()/i.test(cleaned)) {
    esci("force_ask", "ATTENZIONE PROTOCOLLO MULTI-AGENTE: lo script run_workflow contiene operazioni di scrittura file o esecuzione shell. Conferma SOLO se autorizzato dal Direttore.");
  }

  esci("allow", "");
}

// 3. Intercettazione swarm: richiedi conferma su action="add" salvo autorizzazione esplicita del Direttore
if (nome === "swarm") {
  const action = String(p?.toolCall?.args?.action ?? p?.toolCall?.args?.Action ?? "").trim().toLowerCase();
  if (action === "add") {
    if (haOverrideDirettore(wsRoots, ["SWARM_AUTHORIZED"])) {
      esci("allow", "");
    }
    esci("force_ask", "ATTENZIONE PROTOCOLLO MULTI-AGENTE: swarm(action=\"add\") avvia worker autonomi al di fuori del protocollo runner .coord/. Conferma SOLO se il Direttore ha invocato esplicitamente /swarm o autorizzato l'operazione.");
  }
  esci("allow", "");
}

if (nome !== "run_command") esci("allow", "");

const cmd = String(p?.toolCall?.args?.CommandLine ?? "");

// Vietato sempre: pubblicazione, distribuzione, migrazione, installazione globale, script piping, permessi saltati.
const VIETATI = [
  [/\b(npm|pnpm|yarn|bun)(\.cmd|\.exe|\.ps1|\.bat)?\s+(publish|deploy)\b/i, "pubblicazione di pacchetto"],
  [/\b(vercel|netlify|flyctl|fly|heroku|gcloud|aws|az)(\.cmd|\.exe|\.ps1|\.bat)?\b.*\b(deploy|publish|up)\b/i, "deploy verso un servizio esterno"],
  [/\b(prisma|knex|alembic|rails)(\.cmd|\.exe|\.ps1|\.bat)?\b.*\bmigrat/i, "migrazione di schema"],
  [/\b(npm|pnpm|yarn|bun)(\.cmd|\.exe|\.ps1|\.bat)?\b.*(-g\b|--global\b|\bglobal\s+add\b)/i, "installazione globale, fuori dal repository"],
  [/\b(curl|iwr|irm|wget)(\.exe)?\b[^|;]*\|\s*(ba)?sh\b/i,               "scaricare ed eseguire uno script in un colpo solo"],
  [/(?:^|[;&|`(\s'"])(?:[^\s;|&]*[\\/])?(ssh|scp)\.exe(?=$|[\s;|&)`'"])|(?:^|[;&|`(\s'"])(ssh|scp)(?=$|[\s;|&)`'"])/i, "accesso shell remoto non autorizzato"],
  [/\bdocker(-compose|\.exe)?\s+(compose\s+)?(down|rm)\b/i,              "arresto o rimozione container di produzione"],
  [/\brclone(\.exe)?\s+delete\b/i,                                       "cancellazione remota di backup su cloud"],
  [/--dangerously-skip-permissions/i,                                    "disattiva i permessi per conto del Direttore"],
  [/--dangerously-bypass-approvals/i,                                    "disattiva le approvazioni per conto del Direttore"],
];
for (const [re, motivo] of VIETATI) if (re.test(cmd)) esci("deny", `Vietato dal protocollo: ${motivo}. Chiedi al Direttore.`);

// git push: vietato (deny) se AGY gira come esecutore di un task (TASK_ATTIVO),
// mentre in sessione interattiva dell'Orchestratore chiede conferma esplicita (force_ask).
if (/\bgit(\.exe)?\b.*\bpush\b/i.test(cmd)) {
  if (process.env.TASK_ATTIVO) {
    esci("deny", "Vietato dal protocollo: git push è una pubblicazione: la autorizza il Direttore. Chiedi al Direttore.");
  }
  esci("force_ask", "ATTENZIONE PROTOCOLLO MULTI-AGENTE: git push è una pubblicazione. Conferma SOLO se autorizzato esplicitamente dal Direttore.");
}

// Cancellazioni su percorsi fuori dal workspace (inclusi percorsi relativi tipo ../ o comandi multipli)
const radici = rawWorkspacePaths.map((x) => normalize(resolve(x)).toLowerCase());
const comandi = cmd.split(/[;&|]+/);
for (const c of comandi) {
  const matchRimozione = c.trim().match(/^(?:rm|del|rmdir|Remove-Item|erase)\b\s*(.*)$/i);
  if (matchRimozione && radici.length) {
    const tokens = matchRimozione[1].split(/\s+/).filter((t) => {
      if (!t || t.startsWith("-")) return false;
      // Su Windows scarta switch DOS tipo /s, /q, /f
      if (process.platform === "win32" && /^\/[a-zA-Z](?:$|[\s"'])/.test(t)) return false;
      return true;
    });
    for (const t of tokens) {
      const pulito = t.replace(/["']/g, "");
      const pathAssoluto = normalize(resolve(pulito)).toLowerCase();
      const dentro = radici.some((r) => pathAssoluto === r || pathAssoluto.startsWith(r + "\\") || pathAssoluto.startsWith(r + "/"));
      if (!dentro) {
        esci("ask", `Il comando cancella un percorso fuori dal workspace (${pulito}). Conferma.`);
      }
    }
  }
}

esci("allow", "");
