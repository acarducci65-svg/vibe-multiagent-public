import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { confrontaSemver, eseguiCliPreflight, eseguiPreflight } from "../preflight.mjs";

assert.equal(confrontaSemver("2.10.0", "2.9.9"), 1);
assert.equal(confrontaSemver("0.171.0-rc.1", "0.171.0"), -1);
assert.equal(confrontaSemver("1.5.16-rc.2", "1.5.16-rc.10"), -1);
assert.equal(confrontaSemver("1.5.16-rc.1", "1.5.16-rc.beta"), -1);
assert.equal(confrontaSemver("1.5.16+abc", "1.5.16+def"), 0);
assert.throws(() => confrontaSemver("1.05.16", "1.5.16"), /semver/i);
assert.throws(() => confrontaSemver("1.5.16-01", "1.5.16"), /semver/i);

const radice = mkdtempSync(join(tmpdir(), "vibe-preflight-"));
try {
  const options = {
    radice,
    env: { ELECTRON_RUN_AS_NODE: "1", VIBE_SKIP_CLAUDE_CLI: "1" },
    now: Date.parse("2026-11-01T12:00:00Z"),
    leggiVersione: cli => ({ claude: "2.1.318 (Claude Code)", codex: "codex-cli 0.170.9", agy: null })[cli],
    avviaControllo: () => ({ status: 0 }),
  };
  mkdirSync(join(radice, ".agent"));
  const iniziale = eseguiPreflight(options);
  assert.deepEqual(iniziale.cli.map(({ nome, stato }) => [nome, stato]), [
    ["claude", "OK"], ["codex", "WARN"], ["agy", "MISSING"],
  ]);
  assert.equal(iniziale.credenzialiClaude, null);
  assert.equal(iniziale.authClaude, null);
  assert.equal(iniziale.avvisoResumeClaude?.stato, "WARN");
  assert.match(iniziale.avvisoResumeClaude?.messaggio, /2\.1\.349/);
  assert.equal(iniziale.avvisoClaudeHeadless?.stato, "WARN");
  assert.match(iniziale.avvisoClaudeHeadless?.messaggio, /2\.1\.353/);

  const v353 = eseguiPreflight({ ...options, leggiVersione: cli => ({ claude: "2.1.353", codex: "0.180.0", agy: "1.5.32" })[cli] });
  assert.equal(v353.avvisoClaudeHeadless?.stato, "WARN");
  assert.match(v353.avvisoClaudeHeadless?.messaggio, /--json-schema/);
  assert.ok(v353.capacitaCodex?.locale?.exec?.includes("--effort"));
  assert.ok(v353.capacitaCodex?.locale?.exec?.includes("--approvals-reviewer"));
  assert.equal(iniziale.cli.find(({ nome }) => nome === "agy").minima, "1.5.24");
  assert.equal(iniziale.authAgy, null);
  assert.equal(iniziale.capacitaCodex, null);
  assert.equal(iniziale.workspace.gitattributes.stato, "WARN");
  assert.equal(iniziale.workspace.coord.stato, "WARN");
  assert.equal(iniziale.workspace.agents.stato, "WARN");
  assert.match(iniziale.workspace.agents.messaggio, /\.agent\//);
  assert.equal(iniziale.workspace.electron.stato, "WARN");

  writeFileSync(join(radice, ".gitattributes"), "* text=auto\n");
  mkdirSync(join(radice, ".coord"));
  mkdirSync(join(radice, ".agents"));
  rmSync(join(radice, ".agent"), { recursive: true });
  const aggiornate = {
    ...options,
    env: { CLAUDE_CONFIG_DIR: radice },
    leggiVersione: () => "v9.10.0",
    avviaControllo: (nome, args) => nome === "claude" && args.join(" ") === "auth status"
      ? { status: 0, output: JSON.stringify({
          authMethod: "claude.ai", loginExpiresAt: "2026-11-11T12:00:00Z", token: "dato-da-escludere",
        }) }
      : { status: 0 },
  };
  const report = eseguiPreflight(aggiornate);
  assert.ok(report.cli.every(({ stato }) => stato === "OK"));
  assert.ok(Object.values(report.workspace).every(({ stato }) => stato === "OK"));
  assert.equal(report.credenzialiClaude.stato, "WARN");
  assert.equal(report.credenzialiClaude.scadenza, "2026-11-11T12:00:00.000Z");
  assert.equal(report.authClaude.stato, "OK");
  assert.equal(report.authClaude.authMethod, "claude.ai");
  assert.match(eseguiCliPreflight([], aggiornate), /Auth Claude OK/);
  assert.doesNotMatch(eseguiCliPreflight(["--json"], aggiornate), /dato-da-escludere/);
  assert.deepEqual(JSON.parse(eseguiCliPreflight(["--json"], aggiornate)), report);
  assert.match(eseguiCliPreflight([], aggiornate), /claude.*OK/i);
  assert.match(eseguiCliPreflight([], aggiornate), /credentials|credenziali/i);

  const daEnv = { ...aggiornate, env: { credential_expires_at: "2026-11-12T12:00:00Z" } };
  assert.equal(eseguiPreflight(daEnv).credenzialiClaude.stato, "OK");
  assert.equal(eseguiPreflight({ ...aggiornate, env: { loginExpiresAt: "2026-10-01" } }).credenzialiClaude.stato, "WARN");
  writeFileSync(join(radice, ".credentials.json"), '{"loginExpiresAt":"2026-12-01"}');
  for (const esito of [
    { status: 1, output: "ENOENT .credentials.json dato-da-escludere" },
    { status: 0, output: "{corrotto" },
    null,
    Object.assign(new Error("ENOENT .credentials.json"), { code: "ENOENT" }),
  ]) {
    const nonVerificabile = {
      ...aggiornate,
      avviaControllo: (_, args) => {
        if (args.join(" ") !== "auth status") return { status: 0 };
        if (esito instanceof Error) throw esito;
        return esito;
      },
    };
    const json = eseguiCliPreflight(["--json"], nonVerificabile);
    const fallito = JSON.parse(json);
    assert.equal(fallito.authClaude.stato, "WARN");
    assert.match(fallito.authClaude.messaggio, /non verificabile/);
    assert.equal(fallito.credenzialiClaude, null);
    assert.doesNotMatch(json, /dato-da-escludere|\.credentials\.json/);
  }

  const chiamate = [];
  const versioni = { claude: "2.1.318", codex: "0.171.0", agy: "1.5.28-rc.1" };
  const controlli = {
    ...options,
    leggiVersione: nome => versioni[nome],
    avviaControllo: (nome, args) => {
      chiamate.push([nome, args]);
      return { status: 1 };
    },
  };
  const hooksFile = join(radice, ".agents", "hooks.json");
  writeFileSync(hooksFile, "{");
  const prerelease = eseguiPreflight(controlli);
  assert.equal(prerelease.authAgy, null);
  assert.equal(prerelease.pluginClaude.stato, "WARN");
  assert.equal(prerelease.workspace.hooksAgy.stato, "WARN");
  assert.deepEqual(chiamate, [["claude", ["plugin", "validate", "."]]]);
  assert.ok(prerelease.capacitaCodex.locale.resume.includes("--output-schema"));
  assert.ok(prerelease.capacitaCodex.locale.exec.includes("--thread-source"));
  assert.ok(prerelease.capacitaCodex.remoto.exec.includes("-o"));
  assert.ok(!prerelease.capacitaCodex.remoto.exec.includes("--output-schema"));
  assert.equal(prerelease.capacitaCodex.cloud, null);

  versioni.agy = "1.5.28";
  versioni.codex = "0.175.0";
  writeFileSync(hooksFile, '{"hooks":{}}');
  chiamate.length = 0;
  const stabile = eseguiPreflight(controlli);
  assert.ok(chiamate.some(([nome, args]) => nome === "agy" && args.join(" ") === "login --status"));
  assert.equal(stabile.authAgy.stato, "WARN");
  assert.equal(stabile.workspace.hooksAgy.stato, "OK");
  assert.ok(stabile.capacitaCodex.cloud.exec.includes("--cloud"));
  assert.equal(eseguiPreflight({ ...controlli, avviaControllo: () => ({ status: 0 }) }).authAgy.stato, "OK");
  assert.equal(eseguiPreflight({ ...controlli, avviaControllo: () => { throw new Error("timeout"); } }).authAgy.stato, "WARN");
} finally {
  rmSync(radice, { recursive: true, force: true });
}

console.log("preflight: collaudi offline superati");
