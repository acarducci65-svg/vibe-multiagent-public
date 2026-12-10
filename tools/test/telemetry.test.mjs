import { raccogliTelemetria, verificaSaluteHook, aggregaCostiClaude, leggiAgentiClaude } from "../telemetry.mjs";

// Test offline: niente `claude agents --json` reale nelle chiamate senza opzioni esplicite.
process.env.VIBE_CLAUDE_AGENTS = "0";
import { writeFileSync, mkdirSync, mkdtempSync, rmSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { strict as assert } from "node:assert";

const testDir = join(tmpdir(), "telemetry-test-" + Date.now());
const coordDir = join(testDir, ".coord");
const tasksDir = join(coordDir, "tasks");
const logsDir = join(coordDir, "logs");

mkdirSync(tasksDir, { recursive: true });
mkdirSync(logsDir, { recursive: true });

// 1. Fixture CURRENT_SPRINT.md
writeFileSync(join(coordDir, "CURRENT_SPRINT.md"), `# Sprint 1 â€” Setup e Core\n\nStato: IN CORSO\n`);

// 2. Fixture Tasks
writeFileSync(join(tasksDir, "T-001.md"), `
# T-001 â€” Motore di Calcolo
Stato: IN CORSO
Proprietario: Claude Code
## File riservati
- src/calc.ts
## Punto di ripresa
- Aggiornato il: 2026-09-11 10:00
- Sto per: implementare la funzione sum
- Fatti: 2026-09-11 10:05 â€” modificati: src/calc.ts
`);

writeFileSync(join(tasksDir, "T-002.md"), `
# T-002 â€” Test Suite
Stato: INTEGRATO
Proprietario: Codex CLI
## File riservati
- tests/calc.test.ts
## Punto di ripresa
- Sto per: nulla, chiuso
`);

// 3. Fixture Logs
writeFileSync(join(logsDir, "T-001.log"), `
Riga log 1
Riga log 2
Riga log 3
`);

// Fixture log raw stream-json (P1-7): due dispatch Claude e un log non-Claude
writeFileSync(join(logsDir, "T-001.jsonl"), [
  JSON.stringify({ type: "system", subtype: "init", session_id: "s1" }),
  "{riga corrotta \"result\"",
  JSON.stringify({ type: "result", subtype: "success", total_cost_usd: 1.25, duration_ms: 1000, num_turns: 3,
    usage: { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 300 },
    modelUsage: { "claude-opus-5-5": { costUSD: 1.25, inputTokens: 10, outputTokens: 20 } }, written_at: "2026-12-10T10:00:00Z" }),
  JSON.stringify({ type: "result", subtype: "error_max_budget_usd", is_error: true, total_cost_usd: 0.5, duration_ms: 500, num_turns: 1,
    modelUsage: { "claude-sonnet-5-5": { costUSD: 0.5, inputTokens: 1, outputTokens: 2 } } }),
].join("\n") + "\n");
writeFileSync(join(logsDir, "T-002.jsonl"), JSON.stringify({ type: "result", status: "success" }) + "\n");

// Esegui telemetria (offline: niente CLI claude per agents; il Mod può risultare active da cache o unverified)
const res = raccogliTelemetria(testDir, null, { agentiClaude: false });

assert.deepEqual(res.sessions, {});
assert.deepEqual(res.worktrees, []);
assert.ok(res, "Telemetria deve restituire un oggetto");
assert.ok(res.projectName, "Telemetria deve contenere projectName");
assert.equal(res.coordDir, ".coord");
assert.ok(res.hookHealth, "Telemetria deve contenere hookHealth (S-3 fix)");
assert.equal(res.hookHealth.ok, true, "Hook health deve risultare ok con file presenti");
assert.equal(res.hookHealth.agy_gate, "active");
assert.ok(["active", "unverified"].includes(res.hookHealth.claude_mod), res.hookHealth.claude_mod);
assert.match(res.hookHealth.sha256.agy_gate, /^[a-f0-9]{64}$/);
assert.match(res.hookHealth.sha256.claude_mod, /^[a-f0-9]{64}$/);

// Costi aggregati dai .jsonl
assert.equal(res.claudeCosts.runs, 2, "solo gli eventi result con metriche Claude");
assert.equal(res.claudeCosts.costUsd, 1.75);
assert.equal(res.claudeCosts.numTurns, 4);
assert.equal(res.claudeCosts.durationMs, 1500);
assert.deepEqual(res.claudeCosts.usage, { inputTokens: 10, outputTokens: 20, cacheReadInputTokens: 300 });
assert.deepEqual(Object.keys(res.claudeCosts.perModel).sort(), ["claude-opus-5-5", "claude-sonnet-5-5"]);
assert.equal(res.claudeCosts.perTask["T-001"].runs, 2);
assert.equal(res.claudeCosts.perTask["T-001"].lastAt, "2026-12-10T10:00:00Z");
assert.equal(res.claudeCosts.perTask["T-002"], undefined, "un result senza metriche non crea voci");
assert.deepEqual(res.claudeFleet, { ok: false, source: "disabled", sessions: [] });
assert.equal(raccogliTelemetria(testDir, null, { agentiClaude: false, costiClaude: false }).claudeCosts, null);
assert.equal(aggregaCostiClaude(join(testDir, "inesistente")).runs, 0);

// S-3 (P1): salute claude_mod da `claude plugin validate`, in cache per impronta, con fallback offline
{
  const base = mkdtempSync(join(tmpdir(), "telemetry-hook-"));
  // hook assenti o vuoti => missing e ok=false (register.js da solo non basta più)
  mkdirSync(join(base, "vuota", "claude-mod", "hooks"), { recursive: true });
  writeFileSync(join(base, "vuota", "claude-mod", "hooks", "register.js"), "export const x = 1;");
  let chiamate = 0;
  const conta = () => { chiamate++; return { ok: true }; };
  const hh = verificaSaluteHook(testDir, join(base, "vuota"), { validaMod: conta, fileCache: null });
  assert.equal(hh.ok, false);
  assert.equal(hh.agy_gate, "missing");
  assert.equal(hh.claude_mod, "missing", "senza manifest e hooks.json il Mod non è caricabile");
  assert.equal(hh.sha256.claude_mod, null);
  assert.equal(chiamate, 0, "nessuna validazione su un Mod mancante");

  // Mod sintetico completo
  const tools = join(base, "tools");
  const mod = join(tools, "claude-mod");
  mkdirSync(join(mod, ".claude-plugin"), { recursive: true });
  mkdirSync(join(mod, "hooks"), { recursive: true });
  writeFileSync(join(tools, "agy-gate.mjs"), "// gate");
  writeFileSync(join(mod, ".claude-plugin", "plugin.json"), JSON.stringify({ name: "m", version: "4.0.0", license: "MIT" }));
  writeFileSync(join(mod, "hooks", "hooks.json"), JSON.stringify({ modules: ["./register.ts"] }));
  writeFileSync(join(mod, "hooks", "register.ts"), "export function register() {}\n");

  // fallback sicuro: validatore non disponibile => unverified, ok resta true
  const off = verificaSaluteHook(testDir, tools, { validaMod: () => null, fileCache: null });
  assert.equal(off.claude_mod, "unverified");
  assert.equal(off.claude_mod_verified, false);
  assert.equal(off.ok, true);
  assert.equal(verificaSaluteHook(testDir, tools, { validaMod: false, fileCache: null }).claude_mod, "unverified");

  // validazione fallita => invalid, ok=false; il validatore che lancia non rompe la telemetria
  writeFileSync(join(mod, "hooks", "register.ts"), "import { readFileSync } from 'node:fs';\n");
  const ko = verificaSaluteHook(testDir, tools, { validaMod: () => ({ ok: false, detail: "cannot import node:fs" }), fileCache: null });
  assert.equal(ko.claude_mod, "invalid");
  assert.equal(ko.ok, false);
  assert.match(ko.claude_mod_validation.detail, /node:fs/);
  assert.equal(ko.claude_mod_validation.source, "custom");

  // cache su file per impronta: seconda lettura senza validatore, invalidata se il Mod cambia
  writeFileSync(join(mod, "hooks", "register.ts"), "export function register(on) {}\n");
  const fileCache = join(base, "cache.json");
  chiamate = 0;
  const a = verificaSaluteHook(testDir, tools, { validaMod: conta, fileCache });
  assert.equal(a.claude_mod, "active");
  assert.equal(a.claude_mod_verified, true);
  assert.equal(chiamate, 1);
  const b = verificaSaluteHook(testDir, tools, { validaMod: () => { throw new Error("non deve servire"); }, fileCache });
  assert.equal(b.claude_mod, "active");
  assert.equal(b.claude_mod_validation.source, "cache");
  assert.equal(b.sha256.claude_mod, a.sha256.claude_mod);
  writeFileSync(join(mod, "hooks", "guardrails.ts"), "export const v = 2;\n");
  const c = verificaSaluteHook(testDir, tools, { validaMod: () => { throw new Error("boom"); }, fileCache });
  assert.notEqual(c.sha256.claude_mod, a.sha256.claude_mod, "un nuovo sorgente cambia l'impronta");
  assert.equal(c.claude_mod, "unverified", "validatore in errore => fallback, non falso verde");
  assert.ok(JSON.parse(readFileSync(fileCache, "utf8"))[a.sha256.claude_mod].ok);

  // modulo dichiarato in hooks.json ma assente => missing
  writeFileSync(join(mod, "hooks", "hooks.json"), JSON.stringify({ modules: ["./assente.ts"] }));
  assert.equal(verificaSaluteHook(testDir, tools, { validaMod: conta, fileCache: null }).claude_mod, "missing");
  rmSync(base, { recursive: true, force: true });
}

// Flotta Claude (P1-11): `claude agents --json` letto in modo difensivo, mockabile offline
{
  const ok = leggiAgentiClaude({ esegui: () => "avviso iniziale\n" + JSON.stringify([
    { pid: 1, sessionId: "s1", name: "n", kind: "interactive", status: "busy", cwd: "C:\\x", startedAt: 0, token: "segreto" },
    "spazzatura", null, { pid: "x", name: 42 },
  ]) });
  assert.equal(ok.ok, true);
  assert.equal(ok.source, "custom");
  assert.deepEqual(ok.sessions, [
    { sessionId: "s1", name: "n", kind: "interactive", status: "busy", cwd: "C:\\x", pid: 1, startedAt: "1970-01-01T00:00:00.000Z" },
    {},
  ]);
  assert.deepEqual(leggiAgentiClaude({ esegui: () => JSON.stringify({ agents: [{ sessionId: "a" }] }) }).sessions, [{ sessionId: "a" }]);
  assert.equal(leggiAgentiClaude({ esegui: () => "non json" }).source, "invalid");
  assert.equal(leggiAgentiClaude({ esegui: () => JSON.stringify({ x: 1 }) }).source, "invalid");
  assert.equal(leggiAgentiClaude({ esegui: () => null }).source, "unavailable");
  assert.equal(leggiAgentiClaude({ esegui: () => { throw new Error("ko"); } }).source, "unavailable");
  const prev = process.env.VIBE_CLAUDE_AGENTS;
  process.env.VIBE_CLAUDE_AGENTS = "0";
  try {
    assert.equal(leggiAgentiClaude().source, "disabled");
  } finally {
    if (prev === undefined) delete process.env.VIBE_CLAUDE_AGENTS; else process.env.VIBE_CLAUDE_AGENTS = prev;
  }
  const viaTelemetria = raccogliTelemetria(testDir, null, { agentiClaude: { esegui: () => "[]" } });
  assert.deepEqual(viaTelemetria.claudeFleet.sessions, []);
  assert.equal(viaTelemetria.claudeFleet.ok, true);
}
assert.ok(res.mail, "Telemetria deve contenere verifica della posta");
assert.equal(res.milestone.titolo, "Sprint 1 â€” Setup e Core");
assert.equal(res.milestone.totale, 2);
assert.equal(res.milestone.completamento, 1);

assert.equal(res.tasks.length, 2);
const t1 = res.tasks.find(t => t.id === "T-001");
assert.equal(t1.stato, "IN CORSO");
assert.equal(t1.proprietario, "Claude Code");
assert.equal(t1.stoPer, "implementare la funzione sum");
assert.match(t1.fatti, /2026-09-11 10:05/);
assert.deepEqual(t1.fileRiservati, ["src/calc.ts"]);

assert.ok(res.circuitBreaker, "Telemetria deve contenere il Circuit Breaker");
assert.equal(res.circuitBreaker.state, "healthy");
assert.ok(res.memoryGraph, "Telemetria deve contenere il Memory Graph");
assert.ok(Array.isArray(res.memoryGraph.nodes), "Memory Graph deve contenere array nodes");
assert.ok(Array.isArray(res.memoryGraph.edges), "Memory Graph deve contenere array edges");
assert.equal(res.memoryGraph.nodes.length, 2, "Memory Graph deve includere i due task di test");
assert.equal(res.memoryGraph.edges.length, 1, "Memory Graph deve collegare i due task in sequenza");

// Verifica flotta agenti
const agClaude = res.agents.find(a => a.name === "Claude Code");
assert.equal(agClaude.status, "running");
assert.equal(agClaude.currentTask, "T-001");

const agCodex = res.agents.find(a => a.name === "Codex CLI");
assert.equal(agCodex.status, "idle");

// Verifica logs
assert.ok(res.logs["T-001"], "Log T-001 deve esistere");
assert.equal(res.logs["T-001"].length, 3);

// Verifica scrittura su disco state.json
const stateJsonPath = join(coordDir, "state.json");
assert.ok(existsSync(stateJsonPath), "state.json deve essere scritto su disco");
const saved = JSON.parse(readFileSync(stateJsonPath, "utf8"));
assert.equal(saved.milestone.titolo, "Sprint 1 â€” Setup e Core");

// Pulizia
rmSync(testDir, { recursive: true, force: true });

// =========================================================================
// TEST SU CASI REALI DI PRODUZIONE (casi complessi e formattazione mista)
// =========================================================================
const testDir2 = join(tmpdir(), "telemetry-real-test-" + Date.now());
const coordDir2 = join(testDir2, ".coord");
const tasksDir2 = join(coordDir2, "tasks");
mkdirSync(tasksDir2, { recursive: true });

writeFileSync(join(coordDir2, "CURRENT_SPRINT.md"), `# Sprint\n\nStato: **IN CORSO** â€” F4, chiusura sprint\n`);

// 28 task INTEGRATO standard
for (let i = 1; i <= 28; i++) {
  const id = `T-${String(i).padStart(3, "0")}`;
  writeFileSync(join(tasksDir2, `${id}.md`), `# ${id}\nStato: INTEGRATO\nProprietario: Claude Code\n`);
}

// 4 task CHIUSO
writeFileSync(join(tasksDir2, "T-029.md"), `# T-029\nStato: CHIUSO\nProprietario: Claude Code\n`);
writeFileSync(join(tasksDir2, "T-030.md"), `# T-030\nStato: CHIUSO\nProprietario: Claude Code\n`);
writeFileSync(join(tasksDir2, "T-031.md"), `# T-031\nStato: CHIUSO\nProprietario: Claude Code\n`);
writeFileSync(join(tasksDir2, "T-032.md"), `# T-032\nStato: CHIUSO\nProprietario: Claude Code\n`);

// 2 task INTEGRATO con testo esteso
writeFileSync(join(tasksDir2, "T-033.md"), `# T-033\nStato: INTEGRATO â€” parte 1 (rilevamento e avviso); la parte 2 sta in T-032\nProprietario: Codex CLI\n`);
writeFileSync(join(tasksDir2, "T-034.md"), `# T-034\nStato: INTEGRATO â€” completato con test\nProprietario: AGY CLI / Claude Code\n`);

const res2 = raccogliTelemetria(testDir2);

// Verifica Punto 1: Tutti i 34 task devono risultare completati (28 + 4 CHIUSO + 2 INTEGRATO estesi)
assert.equal(res2.milestone.totale, 34, "Totale task deve essere 34");
assert.equal(res2.milestone.completamento, 34, `Attesi 34 completati, ottenuti ${res2.milestone.completamento}`);
assert.equal(res2.milestone.stato, "IN CORSO â€” F4, chiusura sprint", "Markdown ** deve essere rimosso da milestone.stato");

// Verifica stato normalizzato e stato esteso su T-033
const t33 = res2.tasks.find(t => t.id === "T-033");
assert.equal(t33.stato, "INTEGRATO", "Stato normalizzato deve essere INTEGRATO");
assert.match(t33.statoEsteso, /parte 1 \(rilevamento e avviso\)/, "Stato esteso deve conservare il testo completo");

// Verifica Punto 2: Riconoscimento AGY CLI
// Creiamo un task IN CORSO assegnato ad AGY CLI
writeFileSync(join(tasksDir2, "T-035.md"), `# T-035\nStato: IN CORSO â€” punto di ripresa aggiornato alle 18:30\nProprietario: AGY CLI\n`);
const res3 = raccogliTelemetria(testDir2);
const agAgy = res3.agents.find(a => a.name === "Antigravity AGY");
assert.equal(agAgy.status, "running", "AGY CLI deve essere riconosciuto e contrassegnato come running");
assert.equal(agAgy.currentTask, "T-035");

// Verifica proprietario misto "AGY CLI / Claude Code": vince il primo nominato (AGY)
writeFileSync(join(tasksDir2, "T-036.md"), `# T-036\nStato: IN CORSO\nProprietario: AGY CLI / Claude Code\n`);
// Creiamo un secondo task in corso per Claude
writeFileSync(join(tasksDir2, "T-037.md"), `# T-037\nStato: IN CORSO\nProprietario: Claude Code\n`);
const res4 = raccogliTelemetria(testDir2);
const agClaude4 = res4.agents.find(a => a.name === "Claude Code");
assert.equal(agClaude4.status, "running", "Claude Code deve essere running");
assert.equal(agClaude4.currentTask, "T-037");

// Verifica formattazione Markdown (con **Stato**: INTEGRATO e - **Proprietario**:)
writeFileSync(join(tasksDir2, "T-038.md"), `# T-038\n**Stato**: INTEGRATO\n**Proprietario**: Antigravity (AGY)\n`);
writeFileSync(join(tasksDir2, "T-039.md"), `# T-039\n- **Stato**: INTEGRATO\n- **Proprietario**: Codex CLI\n`);
const res5 = raccogliTelemetria(testDir2);
const t38 = res5.tasks.find(t => t.id === "T-038");
assert.equal(t38.stato, "INTEGRATO", "Deve gestire **Stato**: INTEGRATO");
const t39 = res5.tasks.find(t => t.id === "T-039");
assert.equal(t39.stato, "INTEGRATO", "Deve gestire - **Stato**: INTEGRATO");

// Verifica Punto 3: canonicalTaskId e isolamento prefissi (evita che TASK-01 collida con TASK-018)
const testDir3 = join(tmpdir(), "telemetry-canon-test-" + Date.now());
const coordDir3 = join(testDir3, ".coord");
const tasksDir3 = join(coordDir3, "tasks");
const logsDir3 = join(coordDir3, "logs");
mkdirSync(tasksDir3, { recursive: true });
mkdirSync(join(logsDir3, "TASK-018"), { recursive: true });

writeFileSync(join(coordDir3, "CURRENT_SPRINT.md"), `# Sprint\nStato: IN CORSO\n`);
writeFileSync(join(tasksDir3, "TASK-018-audit.md"), `# TASK-018-audit\nStato: COMPLETATO\nProprietario: Claude Code\n`);
writeFileSync(join(tasksDir3, "TASK-019-verify.md"), `# TASK-019-verify\nStato: IN VERIFICA\nProprietario: Antigravity AGY\n`);

// Scriviamo un file log TASK-01.log ingannevole e una cartella di evidenze TASK-018
writeFileSync(join(logsDir3, "TASK-01.log"), `LOG ERRATO PER TASK 01\n`);
writeFileSync(join(logsDir3, "TASK-018", "build-evidence.txt"), `LOG CORRETTO TASK 018\n`);

const resCanon = raccogliTelemetria(testDir3);
const t18 = resCanon.tasks.find(t => t.id === "TASK-018-audit");
assert.equal(t18.stato, "INTEGRATO", "COMPLETATO deve mappare a INTEGRATO");
const log18 = resCanon.logs["TASK-018-audit"];
assert.ok(log18, "I log per TASK-018-audit devono essere trovati");
assert.ok(!JSON.stringify(log18).includes("LOG ERRATO PER TASK 01"), "TASK-018 non deve MAI associare TASK-01.log per falso prefisso");
assert.ok(JSON.stringify(log18).includes("LOG CORRETTO TASK 018"), "Deve raccogliere le evidenze dalla cartella logs/TASK-018/");

const t19 = resCanon.tasks.find(t => t.id === "TASK-019-verify");
assert.equal(t19.stato, "IN VERIFICA", "Stato IN VERIFICA deve essere riconosciuto");
assert.equal(resCanon.milestone.inCorso, 1, "IN VERIFICA deve contare come in corso");

// Verifica Punto 4: UTF-16LE log decoder e transizione Revisore per task CONSEGNATO
const utf16Buf = Buffer.from("\ufeffLog scritto in UTF-16LE da PowerShell redirect >\nAltra riga di log\n", "utf16le");
writeFileSync(join(logsDir3, "TASK-020.log"), utf16Buf);
writeFileSync(join(tasksDir3, "TASK-020-review.md"), `# TASK-020-review\nStato: CONSEGNATO\nProprietario: Codex CLI\nRevisore: Claude Code CLI\nIntegratore: Antigravity AGY\n`);

const resReview = raccogliTelemetria(testDir3);
const log20 = resReview.logs["TASK-020-review"];
assert.ok(log20, "I log per TASK-020 devono essere recuperati");
assert.ok(log20[0].includes("Log scritto in UTF-16LE"), "UTF-16LE con BOM deve essere decodificato correttamente senza spazi o byte NUL");
assert.ok(!log20[0].includes("\u0000"), "Nessun carattere NUL deve essere presente nel log decodificato");

const agClaudeRev = resReview.agents.find(a => a.name === "Claude Code");
const agCodexRev = resReview.agents.find(a => a.name === "Codex CLI");
assert.equal(agCodexRev.status, "idle", "Codex deve essere idle poichÃ© il task Ã¨ CONSEGNATO");
assert.equal(agClaudeRev.status, "reviewing", "Claude deve essere in stato reviewing poichÃ© Ã¨ il Revisore del task CONSEGNATO");
assert.ok(agClaudeRev.currentTask.includes("TASK-020-review"), "Claude deve avere il task di revisione assegnato");

// Verifica Punto 5: Peer review implicita e transizione stato sprint
const testDir4 = join(tmpdir(), "vibe-test-telemetry-peer-" + Date.now());
const coordDir4 = join(testDir4, ".coord");
const tasksDir4 = join(coordDir4, "tasks");
mkdirSync(tasksDir4, { recursive: true });
writeFileSync(join(coordDir4, "CURRENT_SPRINT.md"), "# Sprint Test\nStato: PIANIFICATO\n");
writeFileSync(join(tasksDir4, "T-001.md"), "# T-001\nStato: CONSEGNATO\nProprietario: Codex CLI\n");
writeFileSync(join(tasksDir4, "T-002.md"), "# T-002\nStato: CONSEGNATO\nProprietario: Claude Code\n");

const resPeer = raccogliTelemetria(testDir4);
assert.equal(resPeer.milestone.stato, "IN CORSO", "Sprint con task consegnati deve risultare IN CORSO anche se file dice PIANIFICATO");
const agClaudePeer = resPeer.agents.find(a => a.name === "Claude Code");
const agAgyPeer = resPeer.agents.find(a => a.name === "Antigravity AGY");
assert.equal(agClaudePeer.status, "reviewing", "Claude Code deve essere reviewing per il task di Codex anche senza annotazione esplicita");
assert.ok(agClaudePeer.currentTask.includes("T-001"), "Claude deve avere T-001");
assert.equal(agAgyPeer.status, "reviewing", "Antigravity AGY deve essere reviewing per il task di Claude Code");
assert.ok(agAgyPeer.currentTask.includes("T-002"), "AGY deve avere T-002");
rmSync(testDir4, { recursive: true, force: true });

// Verifica Punto 6: Deduzione automatica stato CONSEGNATO da handover presente
const testDir5 = join(tmpdir(), "vibe-test-telemetry-handover-" + Date.now());
const coordDir5 = join(testDir5, ".coord");
const tasksDir5 = join(coordDir5, "tasks");
const handoverDir5 = join(coordDir5, "handover");
mkdirSync(tasksDir5, { recursive: true });
mkdirSync(handoverDir5, { recursive: true });
writeFileSync(join(coordDir5, "CURRENT_SPRINT.md"), "# Sprint Test Handover\nStato: IN CORSO\n");
// Task con Stato: IN CORSO nel markdown
writeFileSync(join(tasksDir5, "T-050-adapter.md"), "# T-050\nStato: IN CORSO\nProprietario: Codex CLI\n");
const contratto = {
  schema_version: "2.1", task_id: "T-050", dispatch_id: "", outcome: "COMPLETO",
  base_sha: "", head_sha: "", acceptance_criteria: [], checks: [],
};
writeFileSync(join(handoverDir5, "T-050.json"), JSON.stringify(contratto));
for (const id of ["T-051", "T-052", "T-053", "T-054"]) {
  writeFileSync(join(tasksDir5, id + ".md"), `# ${id}\nStato: IN CORSO\n`);
}
writeFileSync(join(handoverDir5, "T-051.md"), JSON.stringify({ ...contratto, task_id: "T-051" }));
writeFileSync(join(handoverDir5, "T-052.md"), "{incompleto");
writeFileSync(join(handoverDir5, "T-052.json"), JSON.stringify({ ...contratto, task_id: "T-052" }));
writeFileSync(join(handoverDir5, "T-053.md"), JSON.stringify(contratto));
writeFileSync(join(handoverDir5, "T-054.json"), JSON.stringify({ task_id: "T-054" }));

const registro = join(coordDir5, "state");
mkdirSync(registro);
const sessions = { "T-050": { provider: "codex", sessionId: "fixture" } };
const worktrees = [{ name: "fixture", path: "sandbox", branch: "fixture" }];
writeFileSync(join(registro, "sessions.json"), JSON.stringify(sessions));
writeFileSync(join(registro, "worktrees.json"), JSON.stringify({ worktrees }));

const resHandover = raccogliTelemetria(testDir5);
const t50 = resHandover.tasks.find(t => t.id === "T-050-adapter");
assert.equal(t50.stato, "CONSEGNATO", "Task con handover JSON presente deve essere dedotto come CONSEGNATO");
assert.equal(resHandover.tasks.find(t => t.id === "T-051").stato, "CONSEGNATO");
for (const id of ["T-052", "T-053", "T-054"]) {
  const task = resHandover.tasks.find(t => t.id === id);
  assert.equal(task.stato, "IN CORSO", id);
  assert.equal(task.handoverValido, false, id);
}
assert.deepEqual(resHandover.sessions, sessions);
assert.deepEqual(resHandover.worktrees, worktrees);
writeFileSync(join(registro, "sessions.json"), "{incompleto");
writeFileSync(join(registro, "worktrees.json"), '{"worktrees":42}');

const quotaVars = ["VIBE_QUOTA_PROBE", "VIBE_ANTHROPIC_QUOTA", "VIBE_MOCK_QUOTA_PAYLOAD"];
const quotaEnv = quotaVars.map(key => process.env[key]);
try {
  for (const key of quotaVars) delete process.env[key];
  const senzaProbe = raccogliTelemetria(testDir5);
  assert.deepEqual(senzaProbe.sessions, {});
  assert.deepEqual(senzaProbe.worktrees, []);
  assert.equal(senzaProbe.quota.source, "disabled");
} finally {
  for (const [i, key] of quotaVars.entries()) {
    if (quotaEnv[i] === undefined) delete process.env[key];
    else process.env[key] = quotaEnv[i];
  }
}

// 6. Test backtick Markdown su Stato, Proprietario, Revisore e Integratore
const testDir6 = mkdtempSync(join(tmpdir(), "vibe-telemetry-backticks-"));
mkdirSync(join(testDir6, ".coord", "tasks"), { recursive: true });
writeFileSync(join(testDir6, ".coord", "CURRENT_SPRINT.md"), "# Sprint Backticks\n- Stato: `IN CORSO`\n");
writeFileSync(
  join(testDir6, ".coord", "tasks", "T-070.md"),
  "# T-070 — Test Backtick\n- Stato: `INTEGRATO`\n- Proprietario: `Codex CLI`\n- Revisore: `Claude Code CLI`\n- Integratore: `Antigravity (AGY)`\n"
);
writeFileSync(
  join(testDir6, ".coord", "tasks", "T-096.md"),
  "# T-096 — Test In Corso\n- **Stato:** `IN CORSO`\n- **Proprietario:** `Claude Code CLI`\n"
);
const resBt = raccogliTelemetria(testDir6);
assert.equal(resBt.milestone.stato, "IN CORSO", "Milestone stato deve rimuovere i backtick");
const t70 = resBt.tasks.find(t => t.id === "T-070");
assert.equal(t70.stato, "INTEGRATO", "Stato con backtick non deve diventare SCONOSCIUTO");
assert.equal(t70.proprietario, "Codex CLI", "Proprietario deve rimuovere i backtick");
assert.equal(t70.revisore, "Claude Code CLI", "Revisore deve rimuovere i backtick");
assert.equal(t70.integratore, "Antigravity (AGY)", "Integratore deve rimuovere i backtick");
const t96 = resBt.tasks.find(t => t.id === "T-096");
assert.equal(t96.stato, "IN CORSO", "Stato **Stato:** `IN CORSO` deve essere riconosciuto");
assert.equal(t96.proprietario, "Claude Code CLI");
rmSync(testDir6, { recursive: true, force: true });

rmSync(testDir5, { recursive: true, force: true });

rmSync(testDir3, { recursive: true, force: true });

rmSync(testDir2, { recursive: true, force: true });
console.log("telemetry: collaudi superati con successo (inclusi casi reali complessi e formattazione mista)");

