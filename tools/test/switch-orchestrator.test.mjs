#!/usr/bin/env node
// Test offline deterministici per tools/switch-orchestrator.mjs (v3.1.0).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { cambiaOrchestratore, leggiOrchestratore, normalizzaOrchestratore } from "../switch-orchestrator.mjs";

const __dirname = import.meta.dirname ?? dirname(fileURLToPath(import.meta.url));
const cliScript = join(__dirname, "..", "switch-orchestrator.mjs");

// 1. Normalizzazione alias
assert.equal(normalizzaOrchestratore("AGY"), "agy");
assert.equal(normalizzaOrchestratore("antigravity"), "agy");
assert.equal(normalizzaOrchestratore("claude-code"), "claude");
assert.equal(normalizzaOrchestratore("Codex"), "codex");
assert.throws(() => normalizzaOrchestratore("altro"), /non valido/);

const dir = mkdtempSync(join(tmpdir(), "vibe-switch-orch-"));
try {
  const coordDir = join(dir, ".coord");
  mkdirSync(coordDir, { recursive: true });
  writeFileSync(
    join(coordDir, "DECISIONS.md"),
    "# Decisioni\n\n| ID | Data | Autore | Decisione |\n|---|---|---|---|\n| DEC-001 | 2026-11-01 | Direttore | Setup iniziale |\n",
    "utf8"
  );
  writeFileSync(
    join(coordDir, "DISPATCH.md"),
    "# Dispatcher & Integratore\n\nContenuto operativo.\n",
    "utf8"
  );

  // 2. Switch a Codex: crea orchestrator.json, aggiorna DECISIONS.md, DISPATCH.md e .codex/hooks.json
  const r1 = cambiaOrchestratore({
    cwd: dir,
    to: "codex",
    reason: "limite 5h Claude esaurito",
    now: new Date("2026-12-04T13:20:00.000Z"),
  });
  assert.equal(r1.ok, true);
  assert.equal(r1.orchestrator.active, "codex");
  assert.equal(r1.orchestrator.previous, null);
  assert.equal(r1.decisionLogged, true);
  assert.equal(r1.dispatchUpdated, true);
  assert.ok(existsSync(join(dir, ".codex", "hooks.json")), "Deve creare .codex/hooks.json");
  assert.match(r1.resumePrompt, /OpenAI Codex CLI/);

  const dec1 = readFileSync(join(coordDir, "DECISIONS.md"), "utf8");
  assert.match(dec1, /ORCHESTRATOR_HANDOVER.*2026-12-04.*OpenAI Codex CLI/);
  const disp1 = readFileSync(join(coordDir, "DISPATCH.md"), "utf8");
  assert.match(disp1, /Orchestratore & Integratore attivo \(v3\.1\).*OpenAI Codex CLI/);

  // 3. Switch successivo da Codex a Claude: preserva history, aggiorna banner (senza duplicarlo) e crea .claude/settings.local.json
  const r2 = cambiaOrchestratore({
    cwd: dir,
    to: "claude",
    reason: "reset quota Anthropic",
    now: new Date("2026-12-04T15:00:00.000Z"),
  });
  assert.equal(r2.orchestrator.active, "claude");
  assert.equal(r2.orchestrator.previous, "codex");
  assert.equal(r2.orchestrator.history.length, 2);
  assert.ok(existsSync(join(dir, ".claude", "settings.local.json")), "Deve creare .claude/settings.local.json");

  const disp2 = readFileSync(join(coordDir, "DISPATCH.md"), "utf8");
  assert.equal((disp2.match(/VIBE_ACTIVE_ORCHESTRATOR_START/g) || []).length, 1, "Il banner non deve duplicarsi");
  assert.match(disp2, /Claude Code/);

  // 4. Lettura persistente + CLI --status --json e --to agy --json
  const letto = leggiOrchestratore(coordDir);
  assert.equal(letto.active, "claude");

  const cliStatus = spawnSync(process.execPath, [cliScript, "--status", "--json"], { cwd: dir, encoding: "utf8" });
  assert.equal(cliStatus.status, 0, cliStatus.stderr);
  assert.equal(JSON.parse(cliStatus.stdout).orchestrator.active, "claude");

  const cliAgy = spawnSync(process.execPath, [cliScript, "--to", "agy", "--reason", "rientro su IDE", "--json"], { cwd: dir, encoding: "utf8" });
  assert.equal(cliAgy.status, 0, cliAgy.stderr);
  const parsedAgy = JSON.parse(cliAgy.stdout);
  assert.equal(parsedAgy.orchestrator.active, "agy");
  assert.equal(parsedAgy.orchestrator.previous, "claude");
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log("switch-orchestrator: tutti i collaudi superati con successo");
