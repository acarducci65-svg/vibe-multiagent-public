import { randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const ALLOW_READ_ONLY = Object.freeze([
  "Read(./**)",
  "Glob",
  "Grep",
  "Skill",
  "WebFetch",
  "WebSearch",
]);

export const ALLOW_WORKSPACE_WRITE = Object.freeze([
  "Read(./**)",
  "Edit(./**)",
  "Write(./**)",
  "Glob",
  "Grep",
  "Skill",
  "WebFetch",
  "WebSearch",
  "Bash",
  "PowerShell",
]);

export const DENY_GUARDRAILS = Object.freeze([
  "Bash(git push*)",
  "Bash(npm publish*)",
  "Bash(pnpm publish*)",
  "Bash(yarn publish*)",
  "Bash(*--dangerously-skip-permissions*)",
  "Bash(*--dangerously-bypass-approvals*)",
  "PowerShell(*git push*)",
  "PowerShell(*--dangerously-skip-permissions*)",
  "PowerShell(*--dangerously-bypass-approvals*)",
]);

function mergeUnici(base, extra) {
  const seen = new Set();
  const out = [];
  for (const list of [base, extra]) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (typeof item === "string" && item.trim() && !seen.has(item)) {
        seen.add(item);
        out.push(item);
      }
    }
  }
  return out;
}

/**
 * Valore di `--permission-mode` (P2): `plan` per read-only, `acceptEdits` altrimenti;
 * con `autoMode: true` diventa `auto`, ammesso solo fuori da read-only e senza override del Direttore
 * (in quei casi è un errore esplicito, non un flag scartato in silenzio).
 */
export function modalitaPermessi(profile, { directorOverride = false, autoMode = false } = {}) {
  if (autoMode === true) {
    if (profile === "read-only") throw new Error("autoMode non è ammesso con il profilo read-only");
    if (directorOverride === true) throw new Error("autoMode è incompatibile con l'override del Direttore");
    return "auto";
  }
  return profile === "read-only" ? "plan" : "acceptEdits";
}

/** Cartella del Claude Mod (plugin) caricato nei dispatch con `--plugin-dir`. */
export const CLAUDE_MOD_DIR = fileURLToPath(new URL("../claude-mod", import.meta.url));

export const PROFILI_CLAUDE = Object.freeze(["read-only", "workspace-write", "host-tools"]);

/** Allowlist dei tool per profilo (`host-tools` condivide quella di `workspace-write`). */
export function allowlistPerProfilo(profile) {
  if (!PROFILI_CLAUDE.includes(profile)) throw new Error(`Profilo Claude non valido: ${profile}`);
  return profile === "read-only" ? [...ALLOW_READ_ONLY] : [...ALLOW_WORKSPACE_WRITE];
}

/**
 * Argomenti CLI per i permessi (P0-2): non dipendono dal trust del workspace, a differenza
 * degli `allow` in `.claude/settings.local.json`, che Claude Code ignora se la cartella non è trusted.
 * Con `--permission-prompts none` ogni richiesta fuori allowlist diventa un deny deterministico
 * invece di lasciare il dispatch `-p` in attesa di un host inesistente.
 */
export function argomentiPermessiClaude(profile, { directorOverride = false, pluginDir = CLAUDE_MOD_DIR, autoMode = false } = {}) {
  const args = [];
  if (directorOverride === true) {
    args.push("--dangerously-skip-permissions");
  } else {
    const allow = allowlistPerProfilo(profile);
    args.push(
      "--permission-mode", modalitaPermessi(profile, { directorOverride, autoMode }),
      "--permission-prompts", "none",
      "--allowedTools", ...allow,
      "--disallowedTools", ...DENY_GUARDRAILS,
    );
  }
  // Il Mod resta caricato anche con override del Direttore: il gate in-process si sblocca
  // solo con DIRECTOR_OVERRIDE=1 o con il file firmato (vedi claude-mod/hooks/register.ts).
  if (pluginDir) args.push("--plugin-dir", pluginDir);
  return args;
}

export const LIVELLI_EFFORT = Object.freeze(["low", "medium", "high", "xhigh", "max"]);
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Flag P1 (costi, resilienza, telemetria, sessioni) della CLI 2.1.337. Tutti opt-in:
 * senza opzioni l'array è vuoto e il comando resta identico alla forma precedente.
 * Input non validi generano un errore esplicito invece di un flag silenziosamente scartato.
 */
export function argomentiP1Claude({
  profile = "workspace-write", directorOverride = false, resumeId,
  maxBudgetUsd, fallbackModel, effort, jsonSchema, includeHookEvents, forwardSubagentText,
  excludeDynamicSystemPromptSections, sessionId, forkSession, restricted,
} = {}) {
  const args = [];
  if (maxBudgetUsd !== undefined && maxBudgetUsd !== null) {
    const n = typeof maxBudgetUsd === "string" && maxBudgetUsd.trim() ? Number(maxBudgetUsd) : maxBudgetUsd;
    if (typeof n !== "number" || !Number.isFinite(n) || n <= 0) {
      throw new Error(`maxBudgetUsd non valido: ${maxBudgetUsd}`);
    }
    args.push("--max-budget-usd", String(n));
  }
  if (fallbackModel !== undefined && fallbackModel !== null) {
    const lista = (Array.isArray(fallbackModel) ? fallbackModel : String(fallbackModel).split(","))
      .map((m) => String(m).trim()).filter(Boolean);
    if (lista.length === 0 || lista.some((m) => /\s/.test(m))) throw new Error(`fallbackModel non valido: ${fallbackModel}`);
    args.push("--fallback-model", lista.join(","));
  }
  if (effort !== undefined && effort !== null) {
    if (!LIVELLI_EFFORT.includes(effort)) throw new Error(`effort non valido: ${effort} (ammessi: ${LIVELLI_EFFORT.join(", ")})`);
    args.push("--effort", effort);
  }
  if (jsonSchema !== undefined && jsonSchema !== null) {
    let testo;
    if (typeof jsonSchema === "string") {
      try {
        JSON.parse(jsonSchema);
      } catch {
        throw new Error("jsonSchema: stringa JSON non valida");
      }
      testo = jsonSchema;
    } else if (typeof jsonSchema === "object" && !Array.isArray(jsonSchema)) {
      testo = JSON.stringify(jsonSchema);
    } else {
      throw new Error("jsonSchema deve essere un oggetto o una stringa JSON");
    }
    args.push("--json-schema", testo);
  }
  if (includeHookEvents === true) args.push("--include-hook-events");
  if (forwardSubagentText === true) args.push("--forward-subagent-text");
  if (excludeDynamicSystemPromptSections === true) args.push("--exclude-dynamic-system-prompt-sections");
  if (sessionId !== undefined && sessionId !== null) {
    if (typeof sessionId !== "string" || !RE_UUID.test(sessionId)) throw new Error(`sessionId deve essere un UUID: ${sessionId}`);
    if (resumeId && forkSession !== true) throw new Error("sessionId con resumeId richiede forkSession: true");
    args.push("--session-id", sessionId);
  }
  if (forkSession === true) {
    if (!resumeId) throw new Error("forkSession richiede resumeId (--resume)");
    args.push("--fork-session");
  }
  if (restricted === true) {
    if (profile !== "read-only") throw new Error("restricted è ammesso solo con il profilo read-only");
    if (directorOverride === true) throw new Error("restricted è incompatibile con l'override del Direttore");
    args.push("--restricted");
  }
  return args;
}

/**
 * Flag P2 (isolamento MCP, sessioni effimere). Opt-in come i P1: senza opzioni l'array è vuoto.
 * - `strictMcpConfig: true` richiede `mcpConfig` e produce `--strict-mcp-config --mcp-config <path>`;
 *   `mcpConfig` da solo produce solo `--mcp-config <path>`.
 * - `noSessionPersistence: true` → `--no-session-persistence`; incompatibile con `resumeId`/`forkSession`.
 */
export function argomentiP2Claude({ resumeId, forkSession, strictMcpConfig, mcpConfig, noSessionPersistence } = {}) {
  const args = [];
  if (mcpConfig !== undefined && mcpConfig !== null) {
    if (typeof mcpConfig !== "string" || !mcpConfig.trim() || /[\r\n\0]/.test(mcpConfig) || mcpConfig.trim().startsWith("-")) {
      throw new Error(`mcpConfig non valido: ${mcpConfig}`);
    }
  }
  if (strictMcpConfig === true) {
    if (mcpConfig === undefined || mcpConfig === null) throw new Error("strictMcpConfig richiede mcpConfig (percorso della configurazione MCP)");
    args.push("--strict-mcp-config");
  }
  if (mcpConfig !== undefined && mcpConfig !== null) args.push("--mcp-config", mcpConfig.trim());
  if (noSessionPersistence === true) {
    if (resumeId) throw new Error("noSessionPersistence è incompatibile con resumeId (--resume)");
    if (forkSession === true) throw new Error("noSessionPersistence è incompatibile con forkSession");
    args.push("--no-session-persistence");
  }
  return args;
}

/**
 * Comando `claude -p` per un dispatch.
 *
 * - `nativeCli: true` (dispatch reale dal runner) attiva per default i permessi via CLI e `--plugin-dir`.
 * - Senza `nativeCli` (anteprima `--cmd`, test storici) resta la forma compatta precedente,
 *   a meno di `permessiCli: true` esplicito.
 * - Opzioni P1 (tutte opt-in, vedi `argomentiP1Claude`): `maxBudgetUsd`, `fallbackModel`, `effort`,
 *   `jsonSchema`, `includeHookEvents`, `forwardSubagentText`, `excludeDynamicSystemPromptSections`,
 *   `sessionId`, `forkSession` (con `resumeId`), `restricted` (solo `read-only`).
 * - Opzioni P2 (opt-in): `autoMode` (`--permission-mode auto`, non read-only né override),
 *   `strictMcpConfig` + `mcpConfig`, `noSessionPersistence` (vedi `argomentiP2Claude`).
 * `--model` e `--resume` restano sempre in coda.
 */
export function buildCommand({
  prompt = "", profile = "workspace-write", model, resumeId, directorOverride,
  nativeCli = false, permessiCli = nativeCli === true, pluginDir = CLAUDE_MOD_DIR,
  autoMode, strictMcpConfig, mcpConfig, noSessionPersistence,
  ...opzioniP1
}) {
  const override = directorOverride === true;
  // Validato prima di tutto: con override il ramo permessi non passa da modalitaPermessi.
  const permissionMode = modalitaPermessi(profile, { directorOverride: override, autoMode });
  const args = ["-p", "--output-format", "stream-json", "--verbose"];
  if (permessiCli === true) {
    args.push(...argomentiPermessiClaude(profile, { directorOverride: override, pluginDir, autoMode }));
  } else if (override) {
    args.push("--dangerously-skip-permissions");
  } else {
    args.push("--permission-mode", permissionMode);
  }
  args.push(...argomentiP1Claude({ ...opzioniP1, profile, directorOverride: override, resumeId }));
  args.push(...argomentiP2Claude({
    resumeId, forkSession: opzioniP1.forkSession, strictMcpConfig, mcpConfig, noSessionPersistence,
  }));
  if (model) args.push("--model", model);
  if (resumeId) args.push("--resume", resumeId);
  return { exe: "claude", args, stdinText: prompt };
}

/**
 * Scrive allow/deny/defaultMode in `<cwd>/.claude/settings.local.json`.
 *
 * Fallback per sessioni interattive e workspace trusted: nei dispatch `-p` i permessi
 * effettivi arrivano da CLI (`argomentiPermessiClaude`), perché un workspace non trusted
 * scarta gli `allow` locali. I `deny` restano comunque utili come secondo livello.
 */
export function assicuraAllowlistClaude(cwd, profile) {
  if (profile !== "read-only" && profile !== "workspace-write" && profile !== "host-tools") {
    throw new Error(`Profilo Claude non valido: ${profile}`);
  }
  const dir = join(cwd, ".claude");
  const path = join(dir, "settings.local.json");
  for (const target of [dir, path]) {
    if (lstatSync(target, { throwIfNoEntry: false })?.isSymbolicLink()) {
      throw new Error(`Percorso Claude non locale: ${target}`);
    }
  }
  let raw;
  try {
    raw = readFileSync(path, "utf8");
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
  const settings = raw === undefined ? {} : JSON.parse(raw);
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
    throw new Error(`Oggetto impostazioni Claude non valido: ${path}`);
  }

  const permissions = settings.permissions ?? {};
  const readOnly = profile === "read-only";
  settings.permissions = {
    ...permissions,
    allow: readOnly ? [...ALLOW_READ_ONLY] : mergeUnici(ALLOW_WORKSPACE_WRITE, permissions.allow),
    deny: mergeUnici(permissions.deny, DENY_GUARDRAILS),
    defaultMode: readOnly ? "plan" : "acceptEdits",
  };

  const updated = JSON.stringify(settings, null, 2) + "\n";
  if (raw !== updated) {
    mkdirSync(dir, { recursive: true });
    const temp = `${path}.${randomUUID()}.tmp`;
    try {
      writeFileSync(temp, updated, { flag: "wx", mode: 0o600 });
      renameSync(temp, path);
    } finally {
      rmSync(temp, { force: true });
    }
  }
  return path;
}

const numero = (v) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

function senzaUndefined(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) if (v !== undefined) out[k] = v;
  return out;
}

/**
 * Metriche di costo e consumo da un evento stream-json `result` (P1-7).
 * Restituisce `null` se l'evento non ne contiene. Solo campi numerici: il JSON della CLI
 * non è documentato come stabile, quindi ogni campo è letto in modo difensivo.
 */
export function metricheDaResult(event) {
  if (!event || typeof event !== "object" || event.type !== "result") return null;
  const u = event.usage && typeof event.usage === "object" ? event.usage : null;
  const usage = u ? senzaUndefined({
    inputTokens: numero(u.input_tokens),
    outputTokens: numero(u.output_tokens),
    cacheReadInputTokens: numero(u.cache_read_input_tokens),
    cacheCreationInputTokens: numero(u.cache_creation_input_tokens),
  }) : null;
  let modelUsage = null;
  if (event.modelUsage && typeof event.modelUsage === "object" && !Array.isArray(event.modelUsage)) {
    modelUsage = {};
    for (const [modello, m] of Object.entries(event.modelUsage)) {
      if (!m || typeof m !== "object") continue;
      modelUsage[modello] = senzaUndefined({
        costUsd: numero(m.costUSD),
        inputTokens: numero(m.inputTokens),
        outputTokens: numero(m.outputTokens),
        cacheReadInputTokens: numero(m.cacheReadInputTokens),
        cacheCreationInputTokens: numero(m.cacheCreationInputTokens),
      });
    }
  }
  const metriche = senzaUndefined({
    costUsd: numero(event.total_cost_usd),
    durationMs: numero(event.duration_ms),
    durationApiMs: numero(event.duration_api_ms),
    numTurns: numero(event.num_turns),
    usage: usage && Object.keys(usage).length ? usage : undefined,
    modelUsage: modelUsage && Object.keys(modelUsage).length ? modelUsage : undefined,
    permissionDenials: Array.isArray(event.permission_denials) ? event.permission_denials.length : undefined,
  });
  if (Object.keys(metriche).length === 0) return null;
  return {
    ...metriche,
    ...(typeof event.subtype === "string" ? { subtype: event.subtype } : {}),
    ...(typeof event.session_id === "string" ? { sessionId: event.session_id } : {}),
  };
}

const FASI_HOOK = Object.freeze({ hook_started: "started", hook_progress: "progress", hook_response: "response" });

function eventoHook(event, emit) {
  const fase = FASI_HOOK[event.subtype];
  const testo = [event.output, event.stdout, event.stderr].find((v) => typeof v === "string" && v) ?? "";
  const exitCode = numero(event.exit_code ?? event.exitCode);
  return emit("hook", senzaUndefined({
    phase: fase,
    hookId: event.hook_id,
    hookName: event.hook_name,
    hookEvent: event.hook_event,
    outcome: typeof event.outcome === "string" ? event.outcome : undefined,
    exitCode,
    // exit 2 o decisione block/deny = l'hook ha bloccato l'azione (es. gate del Mod)
    blocked: fase === "response"
      ? exitCode === 2 || /"(?:decision|permissionDecision)"\s*:\s*"(?:block|deny)"/.test(testo) : undefined,
    detail: testo ? testo.slice(0, 2000) : undefined,
  }));
}

export function parseEvent(line) {
  let event;
  try {
    event = JSON.parse(line);
  } catch {
    return [];
  }
  if (!event || typeof event !== "object") return [];
  const emit = (type, fields) => ({ provider: "claude", type, ...fields });
  switch (event.type) {
    case "system":
      if (event.subtype === "init" && event.session_id) {
        return [emit("session", {
          sessionId: event.session_id,
          ...(typeof event.model === "string" ? { model: event.model } : {}),
        })];
      }
      return FASI_HOOK[event.subtype] ? [eventoHook(event, emit)] : [];
    case "assistant":
    case "user": {
      const contents = event.message?.content;
      if (!Array.isArray(contents)) return [];
      // Con --forward-subagent-text i messaggi dei subagent portano parent_tool_use_id (P1-6):
      // il campo è propagato solo se presente, così gli eventi del thread principale restano invariati.
      const parent = typeof event.parent_tool_use_id === "string" && event.parent_tool_use_id
        ? { parentToolUseId: event.parent_tool_use_id } : {};
      return contents.flatMap(item => {
        if (!item) return [];
        if (item.type === "tool_use") return [emit("tool_call", { name: item.name, input: item.input, ...parent })];
        if (item.type === "tool_result") {
          return [emit("tool_result", { isError: Boolean(item.is_error), detail: item.content, ...parent })];
        }
        return item.type === "text" && event.type === "assistant" ? [emit("text", { text: item.text, ...parent })] : [];
      });
    }
    case "result":
    case "error": {
      const metrics = metricheDaResult(event);
      // v3.2.1: subtype "error_*" (es. error_during_execution, error_max_turns) è un errore anche senza is_error.
      const isError = Boolean(event.is_error) || event.type === "error"
        || (typeof event.subtype === "string" && /error/i.test(event.subtype));
      // v3.2.1: result "" non deve nascondere errors/message (il vecchio `??` si fermava alla stringa vuota).
      const significativo = (v) => v !== undefined && v !== null && v !== ""
        && !(Array.isArray(v) && v.length === 0);
      const detail = [event.result, event.errors, event.message].find(significativo)
        ?? event.result ?? event.errors ?? event.message;
      const empty = !isError && event.result === "" && !significativo(event.errors);
      return [emit(isError ? "error" : "done", {
        detail,
        ...(empty ? { empty: true } : {}),
        ...(metrics ? { metrics } : {}),
      })];
    }
    default:
      return [];
  }
}
