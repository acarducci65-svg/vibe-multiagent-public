import { randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = import.meta.dirname ?? dirname(fileURLToPath(import.meta.url));
const DEFAULT_GATE_SCRIPT = resolve(__dirname, "..", "agy-gate.mjs");
const DEFAULT_CHECKPOINT_SCRIPT = resolve(__dirname, "..", "agy-checkpoint.mjs");
const DEFAULT_QUOTA_BANNER_SCRIPT = resolve(__dirname, "..", "agy-quota-banner.mjs");

const AGY_PRE_TOOL_MATCHER = "run_command|write_file|edit_file|write_to_file|replace_file_content|multi_replace_file_content|run_workflow|swarm";
const AGY_POST_TOOL_MATCHER = "write_file|edit_file|write_to_file|replace_file_content|multi_replace_file_content";
const AGY_REDACT_POST_TOOL_MATCHER = "run_command|read_file|view_file|grep_search|search_web|command_status|read_url_content|call_mcp_tool|read_resource";
const AGY_INPUT_FORMATS = new Set(["text", "stream-json"]);

function normalizzaPercorsoComando(scriptPath) {
  return String(scriptPath).replace(/\\/g, "/");
}

export function assicuraGuardrailAgy(cwd, options = {}) {
  const opts = typeof options === "string" ? { gateScript: options } : (options ?? {});
  const gateScript = opts.gateScript || DEFAULT_GATE_SCRIPT;
  const checkpointScript = opts.checkpointScript || DEFAULT_CHECKPOINT_SCRIPT;
  const quotaBannerScript = opts.quotaBannerScript || DEFAULT_QUOTA_BANNER_SCRIPT;
  const coordRel = opts.coordRel || ".coord";

  const dir = join(cwd, ".agents");
  const path = join(dir, "hooks.json");
  for (const target of [dir, path]) {
    if (lstatSync(target, { throwIfNoEntry: false })?.isSymbolicLink()) {
      throw new Error(`Percorso AGY non locale: ${target}`);
    }
  }

  let raw;
  try {
    raw = readFileSync(path, "utf8");
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
  const config = raw === undefined ? {} : JSON.parse(raw);
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    throw new Error(`File hooks.json AGY non valido: ${path}`);
  }

  const proto = config["protocollo-multi-agente"] &&
    typeof config["protocollo-multi-agente"] === "object" &&
    !Array.isArray(config["protocollo-multi-agente"])
    ? { ...config["protocollo-multi-agente"] }
    : {};

  const gateCmd = `node "${normalizzaPercorsoComando(gateScript)}"`;
  const checkpointCmd = `node "${normalizzaPercorsoComando(checkpointScript)}" --coord ${coordRel}`;
  const sessionStartCmd = `node "${normalizzaPercorsoComando(quotaBannerScript)}" --event SessionStart`;
  const preInvocationCmd = `node "${normalizzaPercorsoComando(quotaBannerScript)}" --event PreInvocation`;
  const stopCmd = `node "${normalizzaPercorsoComando(gateScript)}" --event Stop --coord ${coordRel}`;

  const preList = Array.isArray(proto.PreToolUse) ? [...proto.PreToolUse] : [];
  const haGate = preList.some(entry =>
    Array.isArray(entry?.hooks) && entry.hooks.some(h => typeof h?.command === "string" && h.command.includes("agy-gate.mjs"))
  );
  if (!haGate) {
    preList.push({
      matcher: AGY_PRE_TOOL_MATCHER,
      hooks: [{ type: "command", command: gateCmd, timeout: 10 }],
    });
  }
  proto.PreToolUse = preList;

  const postList = Array.isArray(proto.PostToolUse) ? [...proto.PostToolUse] : [];
  const haCheckpoint = postList.some(entry =>
    Array.isArray(entry?.hooks) && entry.hooks.some(h => typeof h?.command === "string" && h.command.includes("agy-checkpoint.mjs"))
  );
  if (!haCheckpoint) {
    postList.push({
      matcher: AGY_POST_TOOL_MATCHER,
      hooks: [{ type: "command", command: checkpointCmd, timeout: 15 }],
    });
  }
  proto.PostToolUse = postList;

  const sessionStartList = Array.isArray(proto.SessionStart) ? [...proto.SessionStart] : [];
  const haSessionStart = sessionStartList.some(h =>
    typeof h?.command === "string" && h.command.includes("agy-quota-banner.mjs")
  );
  if (!haSessionStart) {
    sessionStartList.push({ type: "command", command: sessionStartCmd, timeout: 15 });
  }
  proto.SessionStart = sessionStartList;

  const preInvList = Array.isArray(proto.PreInvocation) ? [...proto.PreInvocation] : [];
  const haPreInvocation = preInvList.some(h =>
    typeof h?.command === "string" && h.command.includes("agy-quota-banner.mjs")
  );
  if (!haPreInvocation) {
    preInvList.push({ type: "command", command: preInvocationCmd, timeout: 20 });
  }
  proto.PreInvocation = preInvList;

  const stopList = Array.isArray(proto.Stop) ? [...proto.Stop] : [];
  const haStop = stopList.some(h =>
    typeof h?.command === "string" && h.command.includes("agy-gate.mjs")
  );
  if (!haStop) {
    stopList.push({ type: "command", command: stopCmd, timeout: 10 });
  }
  proto.Stop = stopList;

  config["protocollo-multi-agente"] = proto;

  const hasRedactionInProto = postList.some(entry =>
    Array.isArray(entry?.hooks) && entry.hooks.some(h => typeof h?.command === "string" && h.command.includes("agy-gate.mjs"))
  );
  if (!hasRedactionInProto) {
    const redactHook = config["protocollo-multi-agente-redazione"] &&
      typeof config["protocollo-multi-agente-redazione"] === "object" &&
      !Array.isArray(config["protocollo-multi-agente-redazione"])
      ? { ...config["protocollo-multi-agente-redazione"] }
      : {};
    const redactPostList = Array.isArray(redactHook.PostToolUse) ? [...redactHook.PostToolUse] : [];
    const haRedazione = redactPostList.some(entry =>
      Array.isArray(entry?.hooks) && entry.hooks.some(h => typeof h?.command === "string" && h.command.includes("agy-gate.mjs"))
    );
    if (!haRedazione) {
      redactPostList.push({
        matcher: AGY_REDACT_POST_TOOL_MATCHER,
        hooks: [{ type: "command", command: `${gateCmd} --event PostToolUse`, timeout: 10 }],
      });
    }
    redactHook.PostToolUse = redactPostList;
    config["protocollo-multi-agente-redazione"] = redactHook;
  }

  const updated = JSON.stringify(config, null, 2) + "\n";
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

export function buildCommand({
  prompt = "",
  profile = "workspace-write",
  model,
  resumeId,
  nativeCli = false,
  effort,
  printTimeout,
  jsonSchema,
  autoMode = false,
  remoteAgent = false,
  project,
  inputFormat,
} = {}) {
  const usaStdin = Boolean(nativeCli && prompt);
  const formatoInput = inputFormat !== undefined && inputFormat !== null ? String(inputFormat).trim() : "";
  if (formatoInput && !AGY_INPUT_FORMATS.has(formatoInput)) {
    throw new Error(`inputFormat AGY non valido: "${formatoInput}". Valori ammessi: text, stream-json.`);
  }
  const args = nativeCli
    ? (usaStdin
      ? ["-p", "--input-format", formatoInput || "text"]
      : (formatoInput ? ["-p", "--input-format", formatoInput] : ["-p"]))
    : (formatoInput ? ["-p", prompt, "--input-format", formatoInput] : ["-p", prompt]);
  args.push("--output-format", "stream-json");
  if (effort !== undefined && effort !== null && String(effort).trim() !== "") {
    args.push("--effort", String(effort).trim());
  }
  if (printTimeout !== undefined && printTimeout !== null && String(printTimeout).trim() !== "") {
    args.push("--print-timeout", String(printTimeout).trim());
  }
  if (jsonSchema !== undefined && jsonSchema !== null) {
    const serialized = typeof jsonSchema === "string" ? jsonSchema.trim() : JSON.stringify(jsonSchema);
    if (serialized) args.push("--json-schema", serialized);
  }
  if (remoteAgent === true) {
    args.push("--remote-agent");
  }
  if (project !== undefined && project !== null && String(project).trim() !== "") {
    args.push("--project", String(project).trim());
  }
  // La CLI installata usa --conversation per riprendere una sessione specifica.
  if (resumeId) args.push(nativeCli ? "--conversation" : "-r", resumeId);
  if (model) args.push("--model", model);
  const usaAutoMode = autoMode === true && profile !== "read-only";
  if (nativeCli) {
    const mode = profile === "read-only" ? "plan" : (usaAutoMode ? "auto" : "accept-edits");
    args.push("--mode", mode);
  } else if (usaAutoMode) {
    args.push("--mode", "auto");
  }
  return usaStdin ? { exe: "agy", args, stdinText: prompt } : { exe: "agy", args };
}

const REGEX_JETSKI_NO_OUTPUT = /jetski:\s*no output produced/i;
const REGEX_UUID = /\b([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b/i;

export function percorsoTranscriptAgy(sessionId, explicitPath) {
  if (typeof explicitPath === "string" && explicitPath.trim()) {
    return explicitPath.trim();
  }
  const id = typeof sessionId === "string" && sessionId.trim() ? sessionId.trim() : "<conversation-id>";
  return `~/.gemini/antigravity-cli/brain/${id}/.system_generated/logs/transcript.jsonl`;
}

function testoErrore(value) {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && typeof value.message === "string") return value.message;
  return "";
}

function creaDiagnosticaJetski(rawDetail, sessionId, explicitTranscriptPath) {
  const transcriptPath = percorsoTranscriptAgy(sessionId, explicitTranscriptPath);
  const base = testoErrore(rawDetail).trim() || "jetski: no output produced";
  const hint = `Probabile permesso/comando negato in headless: ispeziona PLANNER_RESPONSE in ${transcriptPath}`;
  return {
    provider: "agy",
    type: "error",
    code: "JETSKI_NO_OUTPUT",
    detail: `${base} — verifica permesso negato in ${transcriptPath}`,
    transcriptPath,
    hint,
  };
}

export function parseEvent(line) {
  let event;
  try {
    event = JSON.parse(line);
  } catch {
    if (typeof line === "string" && REGEX_JETSKI_NO_OUTPUT.test(line)) {
      const extractedId = line.match(REGEX_UUID)?.[1];
      return [creaDiagnosticaJetski(line.trim(), extractedId)];
    }
    return [];
  }
  if (!event || typeof event !== "object") return [];
  const emit = (type, fields) => ({ provider: "agy", type, ...fields });
  const sessionId = event.conversation_id ?? event.session_id ?? event.sessionId ?? event.thread_id ?? event.threadId;
  const eventTranscriptPath = event.transcript_path ?? event.transcriptPath;
  switch (event.event ?? event.type) {
    case "init":
    case "session":
    case "session_start":
    case "system":
      return sessionId ? [emit("session", { sessionId })] : [];
    case "step_update": {
      const step = event.step_update;
      if (!step) return [];
      if (step.step_type === "agent_response" && step.text_delta) return [emit("text", { text: step.text_delta })];
      // Ogni step tool può avere più aggiornamenti ACTIVE. Il record DONE contiene entrambi i dati.
      if (step.step_type !== "tool" || step.state !== "DONE") return [];
      const tool = step.tool_info ?? {};
      const name = tool.name ?? step.tool_name;
      return [
        emit("tool_call", { name, input: tool.parameters }),
        emit("tool_result", { name, isError: Boolean(tool.error), detail: tool.error?.message ?? tool.error ?? tool.output }),
      ];
    }
    case "message":
      return event.role === "assistant" && typeof event.content === "string"
        ? [emit("text", { text: event.content })] : [];
    case "text":
      return [emit("text", { text: event.text })];
    case "tool_use":
    case "tool_call":
      return [emit("tool_call", {
        name: event.tool_name ?? event.name,
        input: event.parameters ?? event.input ?? event.arguments,
      })];
    case "tool_result":
      return [emit("tool_result", {
        name: event.tool_name ?? event.name,
        isError: Boolean(event.is_error || event.isError || event.error || ["error", "failed"].includes(event.status)),
        detail: event.error?.message ?? event.error ?? event.output ?? event.detail,
      })];
    case "error": {
      const rawDetail = event.message ?? event.error?.message ?? event.error;
      if (REGEX_JETSKI_NO_OUTPUT.test(testoErrore(rawDetail))) {
        return [creaDiagnosticaJetski(rawDetail, sessionId, eventTranscriptPath)];
      }
      return [emit("error", { detail: rawDetail })];
    }
    case "result":
    case "done": {
      const result = event.event === "result" ? event.result ?? {} : event;
      const rawDetail = result.error?.message ?? result.error ?? result.response ?? result.result;
      const resultSessionId = sessionId ?? result.conversation_id ?? result.session_id ?? result.sessionId;
      const resultTranscriptPath = result.transcript_path ?? result.transcriptPath ?? eventTranscriptPath;
      if (REGEX_JETSKI_NO_OUTPUT.test(testoErrore(rawDetail))) {
        return [creaDiagnosticaJetski(rawDetail, resultSessionId, resultTranscriptPath)];
      }
      const failed = Boolean(result.is_error || result.error) || /^(error|failed)$/i.test(result.status ?? "");
      return [emit(failed ? "error" : "done", { detail: rawDetail })];
    }
    default:
      return [];
  }
}
