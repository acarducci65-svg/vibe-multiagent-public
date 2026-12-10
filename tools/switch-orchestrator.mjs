#!/usr/bin/env node
// Switch dinamico dell'Orchestratore & Integratore (v3.1.0):
// consente il passaggio di consegne immediato tra Antigravity (agy), Claude Code (claude)
// e OpenAI Codex CLI (codex) in caso di esaurimento quota o cambio ambiente.
// Scrive atomicamente .coord/state/orchestrator.json, traccia l'evento in DECISIONS.md,
// aggiorna il banner in DISPATCH.md e assicura i guardrail nativi del nuovo orchestratore.
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assicuraGuardrailAgy } from "./adapters/agy.mjs";
import { assicuraAllowlistClaude } from "./adapters/claude.mjs";
import { assicuraGuardrailCodex } from "./adapters/codex.mjs";

export const ORCHESTRATORI = Object.freeze({
  agy: Object.freeze({
    id: "agy",
    displayName: "Antigravity (AGY)",
    startHint: "Apri la chat di Antigravity IDE (o `agy`) nel repository e incolla il prompt di ripresa.",
    notes: "Usa la quota Google; protetto da .agents/hooks.json (agy-gate.mjs).",
  }),
  claude: Object.freeze({
    id: "claude",
    displayName: "Claude Code",
    startHint: "Avvia `claude` nel repository (o VS Code Claude Extension) e incolla il prompt di ripresa.",
    notes: "Usa la quota Anthropic; allowlist scoped e deny guardrails assicurati in .claude/settings.local.json.",
  }),
  codex: Object.freeze({
    id: "codex",
    displayName: "OpenAI Codex CLI",
    startHint: "Avvia `codex --sandbox danger-full-access` nel repository e incolla il prompt di ripresa.",
    notes: "Usa la quota OpenAI; richiede danger-full-access per lanciare le altre CLI via runner.mjs, protetto da .codex/hooks.json (codex-gate.mjs).",
  }),
});

export function normalizzaOrchestratore(valore) {
  const v = String(valore ?? "").trim().toLowerCase();
  if (v === "agy" || v === "antigravity") return "agy";
  if (v === "claude" || v === "claude-code" || v === "claudecode") return "claude";
  if (v === "codex" || v === "codex-cli" || v === "openai") return "codex";
  throw new Error(`Orchestratore non valido: "${valore}". Valori ammessi: agy, claude, codex.`);
}

function scriviAtomico(filePath, contenuto) {
  mkdirSync(resolve(filePath, ".."), { recursive: true });
  const temp = `${filePath}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temp, contenuto, { encoding: "utf8", flag: "wx" });
    renameSync(temp, filePath);
  } finally {
    rmSync(temp, { force: true });
  }
}

export function leggiOrchestratore(dirCoord) {
  const pathFile = join(dirCoord, "state", "orchestrator.json");
  if (!existsSync(pathFile)) return null;
  try {
    const data = JSON.parse(readFileSync(pathFile, "utf8"));
    if (!data || typeof data !== "object" || typeof data.active !== "string") return null;
    return data;
  } catch {
    return null;
  }
}

function registraDecisione(dirCoord, { previous, active, reason, authorizedBy, switchedAt }) {
  const decPath = join(dirCoord, "DECISIONS.md");
  if (!existsSync(decPath)) return false;
  const raw = readFileSync(decPath, "utf8");
  const dataBreve = switchedAt.slice(0, 10);
  const fromLabel = previous ? (ORCHESTRATORI[previous]?.displayName ?? previous) : "non-registrato";
  const toLabel = ORCHESTRATORI[active].displayName;
  const motivoPulito = String(reason || "Cambio orchestratore").replace(/[\r\n|]+/g, " ").trim();
  const garantePulito = String(authorizedBy || "Direttore").replace(/[\r\n|]+/g, " ").trim();

  // Se il file usa una tabella Markdown, appendi una riga coerente; altrimenti usa elenco puntato.
  const usaTabella = /^\|[^\r\n]+\|\s*$/m.test(raw) && /^\|[\s:-]+\|/m.test(raw);
  const riga = usaTabella
    ? `| ORCHESTRATOR_HANDOVER | ${dataBreve} | ${garantePulito} | Passaggio Orchestratore & Integratore: ${fromLabel} -> ${toLabel} (${motivoPulito}) |`
    : `- **ORCHESTRATOR_HANDOVER (${dataBreve}, ${garantePulito})**: passaggio Orchestratore & Integratore da ${fromLabel} a **${toLabel}** (motivo: ${motivoPulito}).`;

  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const sep = raw.endsWith("\n") ? "" : eol;
  scriviAtomico(decPath, `${raw}${sep}${riga}${eol}`);
  return true;
}

const BANNER_START = "<!-- VIBE_ACTIVE_ORCHESTRATOR_START -->";
const BANNER_END = "<!-- VIBE_ACTIVE_ORCHESTRATOR_END -->";

function aggiornaBannerDispatch(dirCoord, { active, previous, reason, switchedAt }) {
  const dispatchPath = join(dirCoord, "DISPATCH.md");
  if (!existsSync(dispatchPath)) return false;
  const raw = readFileSync(dispatchPath, "utf8");
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const info = ORCHESTRATORI[active];
  const prevStr = previous ? ` (subentrato a ${ORCHESTRATORI[previous]?.displayName ?? previous})` : "";
  const banner = [
    BANNER_START,
    `> **Orchestratore & Integratore attivo (v3.1):** **${info.displayName}** (\`${info.id}\`)${prevStr} · dal ${switchedAt.slice(0, 16).replace("T", " ")} UTC · Motivo: ${reason}`,
    BANNER_END,
  ].join(eol);

  const re = new RegExp(`${BANNER_START}[\\s\\S]*?${BANNER_END}`, "m");
  let next;
  if (re.test(raw)) {
    next = raw.replace(re, banner);
  } else {
    const mH1 = raw.match(/^#\s+[^\r\n]+/m);
    if (mH1) {
      const idx = mH1.index + mH1[0].length;
      next = `${raw.slice(0, idx)}${eol}${eol}${banner}${raw.slice(idx)}`;
    } else {
      next = `${banner}${eol}${eol}${raw}`;
    }
  }
  scriviAtomico(dispatchPath, next);
  return true;
}

export function costruisciPromptRipresa({ active, previous, coordRel = ".coord", reason }) {
  const info = ORCHESTRATORI[active];
  const fromStr = previous ? ` Subentri a ${ORCHESTRATORI[previous]?.displayName ?? previous} (${reason}).` : "";
  return [
    `Assumi il ruolo di Orchestratore & Integratore attivo (${info.displayName}).${fromStr}`,
    `Leggi prima AGENTS.md, ${coordRel}/CURRENT_SPRINT.md, ${coordRel}/DISPATCH.md e ${coordRel}/state/orchestrator.json.`,
    `Verifica eventuali task IN CORSO o CONSEGNATO in ${coordRel}/tasks/ e ${coordRel}/handover/ (validandoli con tools/validate-handover.mjs prima di promuovere a INTEGRATO).`,
    `Usa sempre tools/runner.mjs con profili espliciti (read-only / workspace-write / host-tools) e non eseguire git push senza autorizzazione esplicita del Direttore.`,
  ].join(" ");
}

export function cambiaOrchestratore({
  cwd = process.cwd(),
  dirCoord,
  coordRel = ".coord",
  to,
  reason = "limite quota / cambio operativo",
  authorizedBy = "Direttore",
  gateScript,
  now = new Date(),
} = {}) {
  const radice = resolve(cwd);
  const coordPath = dirCoord ? resolve(radice, dirCoord) : resolve(radice, coordRel);
  const target = normalizzaOrchestratore(to);
  const esistente = leggiOrchestratore(coordPath);
  const previous = esistente?.active ?? null;
  const switchedAt = now instanceof Date ? now.toISOString() : new Date(now).toISOString();
  const info = ORCHESTRATORI[target];

  const history = Array.isArray(esistente?.history) ? [...esistente.history] : [];
  history.push({ from: previous, to: target, switchedAt, reason, authorizedBy });

  const stato = {
    schema_version: "1.0",
    active: target,
    displayName: info.displayName,
    previous,
    switchedAt,
    reason,
    authorizedBy,
    history: history.slice(-20),
  };

  const statePath = join(coordPath, "state", "orchestrator.json");
  scriviAtomico(statePath, JSON.stringify(stato, null, 2) + "\n");

  const decisionLogged = registraDecisione(coordPath, stato);
  const dispatchUpdated = aggiornaBannerDispatch(coordPath, stato);

  let guardrailPath = null;
  if (target === "codex") {
    guardrailPath = assicuraGuardrailCodex(radice, gateScript);
  } else if (target === "claude") {
    guardrailPath = assicuraAllowlistClaude(radice, "workspace-write");
  } else if (target === "agy") {
    guardrailPath = assicuraGuardrailAgy(radice, { gateScript, coordRel });
  }

  const resumePrompt = costruisciPromptRipresa({
    active: target,
    previous,
    coordRel,
    reason,
  });

  return {
    ok: true,
    statePath,
    orchestrator: stato,
    decisionLogged,
    dispatchUpdated,
    guardrailPath,
    startHint: info.startHint,
    notes: info.notes,
    resumePrompt,
  };
}

function parseArgs(argv) {
  const opts = { coord: ".coord", reason: "limite quota / cambio operativo", by: "Direttore", json: false, status: false, to: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--to" || a === "-t") opts.to = argv[++i];
    else if (a === "--coord" || a === "-c") opts.coord = argv[++i];
    else if (a === "--reason" || a === "-r") opts.reason = argv[++i];
    else if (a === "--by") opts.by = argv[++i];
    else if (a === "--json") opts.json = true;
    else if (a === "--status") opts.status = true;
    else if (a === "--help" || a === "-h") opts.help = true;
  }
  return opts;
}

const USO = [
  "Uso:",
  "  node tools/switch-orchestrator.mjs --to <agy|claude|codex> [--coord .coord] [--reason \"...\"] [--by \"Direttore\"] [--json]",
  "  node tools/switch-orchestrator.mjs --status [--coord .coord] [--json]",
].join("\n") + "\n";

const isCli = process.argv[1] && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1]);
if (isCli) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.help || (!opts.status && !opts.to)) {
      process.stdout.write(USO);
      process.exit(opts.help ? 0 : 1);
    }
    const coordPath = resolve(process.cwd(), opts.coord);
    if (opts.status) {
      const corrente = leggiOrchestratore(coordPath);
      if (opts.json) {
        process.stdout.write(JSON.stringify({ ok: true, orchestrator: corrente }, null, 2) + "\n");
      } else if (!corrente) {
        process.stdout.write("Nessuno switch registrato in .coord/state/orchestrator.json (orchestratore di default da AGENTS.md).\n");
      } else {
        process.stdout.write(`Orchestratore attivo: ${corrente.displayName} (${corrente.active}) dal ${corrente.switchedAt} — motivo: ${corrente.reason}\n`);
      }
      process.exit(0);
    }

    const res = cambiaOrchestratore({
      cwd: process.cwd(),
      coordRel: opts.coord,
      to: opts.to,
      reason: opts.reason,
      authorizedBy: opts.by,
    });
    if (opts.json) {
      process.stdout.write(JSON.stringify(res, null, 2) + "\n");
    } else {
      process.stdout.write(`Orchestratore attivo aggiornato a: ${res.orchestrator.displayName} (${res.orchestrator.active})\n`);
      if (res.orchestrator.previous) process.stdout.write(`Precedente: ${res.orchestrator.previous}\n`);
      process.stdout.write(`Stato salvato: ${res.statePath}\n`);
      if (res.guardrailPath) process.stdout.write(`Guardrail assicurato: ${res.guardrailPath}\n`);
      process.stdout.write(`Avvio consigliato: ${res.startHint}\n`);
      process.stdout.write(`Nota: ${res.notes}\n\nPrompt di ripresa:\n${res.resumePrompt}\n`);
    }
  } catch (err) {
    process.stderr.write(`Errore: ${err.message}\n${USO}`);
    process.exit(1);
  }
}
