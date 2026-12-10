import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = import.meta.dirname ?? dirname(fileURLToPath(import.meta.url));
const DEFAULT_GATE_SCRIPT = resolve(__dirname, "..", "codex-gate.mjs");

export function mappaSandboxCodex(profile = "workspace-write") {
  if (profile === "read-only") return "read-only";
  if (profile === "host-tools") return "danger-full-access";
  return "workspace-write";
}

export function assicuraGuardrailCodex(cwd, gateScript = DEFAULT_GATE_SCRIPT) {
  const script = resolve(gateScript);
  if (!lstatSync(script, { throwIfNoEntry: false })?.isFile() || /["`$%!\r\n]/.test(script)) {
    throw new Error(`Script del gate Codex non valido: ${script}`);
  }
  const dir = join(cwd, ".codex");
  const path = join(dir, "hooks.json");
  for (const target of [dir, path]) {
    if (lstatSync(target, { throwIfNoEntry: false })?.isSymbolicLink()) {
      throw new Error(`Percorso Codex non locale: ${target}`);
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
    throw new Error(`File hooks.json Codex non valido: ${path}`);
  }
  const hooks = config.hooks === undefined ? {} : config.hooks;
  const preList = hooks?.PreToolUse === undefined ? [] : hooks.PreToolUse;
  if (!hooks || typeof hooks !== "object" || Array.isArray(hooks) || !Array.isArray(preList)
    || preList.some(entry => !Array.isArray(entry?.hooks))) {
    throw new Error(`Configurazione PreToolUse non valida in hooks.json: ${path}`);
  }
  const gateCmd = `node "${script.replace(/\\/g, "/")}"`;
  const gateValido = h => h?.type === "command" && h.command === gateCmd;
  // La regola precedente era globale. Il payload del gate richiede un comando shell.
  for (const entry of preList) {
    if (entry.matcher === "*" && entry.hooks.length === 1 && gateValido(entry.hooks[0])) {
      entry.matcher = "Bash";
    }
    for (const hook of entry.hooks.filter(gateValido)) {
      hook.onFailure = "block";
    }
  }
  const giaPresente = preList.some(entry => entry.matcher === "Bash" && entry.hooks.some(gateValido));
  if (!giaPresente) {
    preList.push({
      matcher: "Bash",
      hooks: [{ type: "command", command: gateCmd, timeout: 10, onFailure: "block" }],
    });
  }
  config.hooks = { ...hooks, PreToolUse: preList };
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

function fuoriDaGit(cwd) {
  const esito = spawnSync("git", ["rev-parse", "--git-dir"], {
    cwd, stdio: "ignore", timeout: 3000, windowsHide: true,
  });
  if (!esito.error) return esito.status !== 0;
  // Il binario Git può mancare anche in una worktree valida per Codex.
  for (let dir = resolve(cwd); ; dir = dirname(dir)) {
    const marker = lstatSync(join(dir, ".git"), { throwIfNoEntry: false });
    if (marker?.isDirectory() || marker?.isFile()) return false;
    if (dir === dirname(dir)) return true;
  }
}

function argomentiReview(review, prompt) {
  if (!review || typeof review !== "object" || Array.isArray(review)
    || Object.keys(review).some(key => !["uncommitted", "base", "commit"].includes(key))) {
    throw new Error("Opzioni review non valide");
  }
  const { uncommitted, base, commit } = review;
  if (uncommitted !== undefined && typeof uncommitted !== "boolean") {
    throw new Error("Opzione review uncommitted non valida");
  }
  const target = [];
  if (uncommitted) target.push(["--uncommitted"]);
  for (const [flag, valore] of [["--base", base], ["--commit", commit]]) {
    if (valore === undefined) continue;
    if (typeof valore !== "string" || !valore.trim() || valore.trimStart().startsWith("-")) {
      throw new Error(`Valore review non valido per ${flag}`);
    }
    target.push([flag, valore]);
  }
  if (typeof prompt !== "string") throw new Error("Prompt review non valido");
  if (prompt.trim()) target.push(["-"]);
  if (target.length !== 1) throw new Error("La review richiede un solo target o un prompt personalizzato");
  return ["review", ...target[0]];
}

export function buildCommand({
  prompt = "", profile = "workspace-write", model, resumeId, nativeCli = false,
  cwd, outputSchema, outputLastMessage, threadSource, review, ephemeral = false,
}) {
  if (resumeId && (review !== undefined || ephemeral)) {
    throw new Error("resume incompatibile con review o ephemeral");
  }
  const reviewArgs = review === undefined ? null : argomentiReview(review, prompt);
  const args = ["exec"];
  const sandbox = reviewArgs ? "read-only" : mappaSandboxCodex(profile);
  // La CLI installata legge --sandbox dal comando exec, prima del sottocomando resume.
  if (resumeId && !nativeCli) args.push("resume", resumeId);
  args.push("--json", "--sandbox", sandbox);
  if (model) args.push("--model", model);
  if (cwd && fuoriDaGit(cwd)) args.push("--skip-git-repo-check");
  if (outputSchema) args.push("--output-schema", outputSchema);
  if (outputLastMessage) args.push("-o", outputLastMessage);
  if (threadSource) args.push("--thread-source", threadSource);
  if (ephemeral) args.push("--ephemeral");
  if (resumeId && nativeCli) args.push("resume", resumeId);
  args.push(...(reviewArgs ?? ["-"]));
  const stdinText = reviewArgs && reviewArgs.at(-1) !== "-" ? "" : prompt;
  return { exe: "codex", args, stdinText };
}

export function parseEvent(line) {
  let event;
  try {
    event = JSON.parse(line);
  } catch {
    return [];
  }
  if (!event || typeof event !== "object") return [];
  const emit = (type, fields) => ({ provider: "codex", type, ...fields });
  switch (event.type) {
    case "thread.started":
      return event.thread_id ? [emit("session", { sessionId: event.thread_id })] : [];
    case "error":
    case "turn.failed":
      return [emit("error", { detail: event.error?.message ?? event.message ?? event.error })];
    case "turn.completed":
      return [emit("done")];
    case "item.started":
    case "item.completed":
      break;
    default:
      return [];
  }

  const item = event.item;
  if (!item) return [];
  const started = event.type === "item.started";
  if (item.type === "agent_message") return started ? [] : [emit("text", { text: item.text })];

  let name;
  let input;
  const completedOnly = ["file_change", "web_search", "image_view"].includes(item.type);
  switch (item.type) {
    case "command_execution":
      name = item.type;
      input = { command: item.command };
      break;
    case "mcp_tool_call":
    case "dynamic_tool_call":
      name = [item.server, item.tool].filter(Boolean).join("/") || item.type;
      input = item.arguments;
      break;
    case "file_change":
      name = item.type;
      input = item.changes?.map(({ path, kind }) => ({ path, kind }));
      break;
    case "web_search":
      name = item.type;
      input = { query: item.query };
      break;
    case "image_view":
      name = item.type;
      input = { path: item.path };
      break;
    default:
      return item.type === "error" ? [emit("error", { detail: item.message })] : [];
  }

  const call = emit("tool_call", { name, input });
  if (started) return completedOnly ? [] : [call];
  const result = emit("tool_result", {
    name,
    isError: item.status === "failed" || item.error != null || item.exit_code != null && item.exit_code !== 0,
    detail: item.error?.message ?? item.aggregated_output ?? item.result,
  });
  return completedOnly ? [call, result] : [result];
}
