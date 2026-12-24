#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync, rmdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const VERSIONI_MINIME = { claude: "2.1.318", codex: "0.171.0", agy: "1.5.24" };
const PLUGIN_CLAUDE = fileURLToPath(new URL("./claude-mod/", import.meta.url));
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([\da-z-]+(?:\.[\da-z-]+)*))?(?:\+[\da-z-]+(?:\.[\da-z-]+)*)?$/i;
const NUMERICO = /^\d+$/;
const MS_GIORNO = 24 * 60 * 60 * 1000;
const METODI_AUTH_CLAUDE = new Set(["claude.ai", "oauth_token", "api_key", "api_key_helper", "third_party"]);

function analizzaSemver(versione) {
  const match = SEMVER.exec(versione);
  const prerelease = match?.[4]?.split(".") ?? [];
  if (!match || match[0] !== versione || prerelease.some(id => /^0\d+$/.test(id))) {
    throw new TypeError(`Versione SemVer non valida: ${versione}`);
  }
  return { core: match.slice(1, 4).map(BigInt), prerelease };
}

function confronta(a, b) {
  return a === b ? 0 : a < b ? -1 : 1;
}

export function confrontaSemver(a, b) {
  const sx = analizzaSemver(a);
  const dx = analizzaSemver(b);
  for (let i = 0; i < sx.core.length; i++) {
    const ordine = confronta(sx.core[i], dx.core[i]);
    if (ordine) return ordine;
  }
  const x = sx.prerelease;
  const y = dx.prerelease;
  if (!x.length || !y.length) return confronta(Boolean(y.length), Boolean(x.length));
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] === y[i]) continue;
    const numericoX = NUMERICO.test(x[i]);
    const numericoY = NUMERICO.test(y[i]);
    if (numericoX && numericoY) return confronta(BigInt(x[i]), BigInt(y[i]));
    if (numericoX !== numericoY) return numericoX ? -1 : 1;
    return confronta(x[i], y[i]);
  }
  return confronta(x.length, y.length);
}

function presenteSuWindows(nome, env) {
  const dirs = [process.cwd(), ...(env.PATH ?? env.Path ?? "").split(delimiter).filter(Boolean)];
  const ext = (env.PATHEXT || ".COM;.EXE;.BAT;.CMD").split(delimiter).filter(Boolean);
  return dirs.some(dir => ext.some(suffisso =>
    statSync(join(dir.replace(/^"|"$/g, ""), nome + suffisso), { throwIfNoEntry: false })?.isFile()));
}

function comandoCli(nome, args, env, cwd, soloStdout = false) {
  const opzioni = { encoding: "utf8", env, cwd, timeout: 3000, windowsHide: true };
  const windows = process.platform === "win32";
  // CMD può usare lo stesso exit code per un comando assente e per uno fallito.
  if (windows && !presenteSuWindows(nome, env)) return null;
  // Gli argomenti sono costanti interne. I percorsi si passano tramite cwd.
  const avvia = stdio => windows
    ? spawnSync([nome, ...args].join(" "), { ...opzioni, stdio, shell: true })
    : spawnSync(nome, args, { ...opzioni, stdio });
  const stderr = soloStdout ? "ignore" : "pipe";
  let esito = avvia(["ignore", "pipe", stderr]);
  let output = soloStdout ? esito.stdout : [esito.stdout, esito.stderr].join("\n");
  if (windows && esito.error?.code === "EPERM") {
    // In ambienti Windows limitati un handle di file può sostituire le pipe.
    const dir = mkdtempSync(join(tmpdir(), "vibe-preflight-cli-"));
    const file = join(dir, "output");
    try {
      const fd = openSync(file, "wx");
      try {
        esito = avvia(["ignore", fd, soloStdout ? "ignore" : fd]);
      } finally {
        closeSync(fd);
      }
      output = readFileSync(file, "utf8");
    } finally {
      rmSync(file, { force: true });
      rmdirSync(dir);
    }
  }
  if (esito.error?.code === "ENOENT" || (windows && esito.status === 9009)) return null;
  return { status: esito.status, output };
}

function versioneDaCli(nome, env) {
  const risultato = comandoCli(nome, ["--version"], env);
  if (!risultato) return null;
  if (risultato.status !== 0) throw new Error("Comando --version non riuscito");
  return risultato.output;
}

function verificaCli(nome, minima, leggiVersione) {
  try {
    const output = leggiVersione(nome);
    if (output == null) return { nome, minima, versione: null, stato: "MISSING", messaggio: "CLI assente" };
    const versione = /(?:^|[^\w.+-])v?(\d+\.\d+\.\d+[\w.+-]*)(?![\w.+-])/im.exec(output)?.[1];
    const compatibile = confrontaSemver(versione, minima) >= 0;
    return {
      nome, minima, versione, stato: compatibile ? "OK" : "WARN",
      messaggio: compatibile ? "Versione compatibile" : "Versione inferiore alla minima consigliata",
    };
  } catch {
    return { nome, minima, versione: null, stato: "WARN", messaggio: "Versione non rilevabile" };
  }
}

function dataScadenza(valore) {
  if (typeof valore === "string" && NUMERICO.test(valore)) valore = Number(valore);
  if (typeof valore === "number") return new Date(valore < 1e12 ? valore * 1000 : valore).getTime();
  return typeof valore === "string" ? Date.parse(valore) : NaN;
}

function verificaAuthClaude(avvia, radice) {
  const nonVerificabile = { stato: "WARN", messaggio: "Stato di autenticazione non verificabile" };
  try {
    const esito = avvia("claude", ["auth", "status"], radice, true);
    if (esito?.status !== 0) return nonVerificabile;
    const { authMethod, loginExpiresAt } = JSON.parse(esito.output);
    if (!METODI_AUTH_CLAUDE.has(authMethod)) return nonVerificabile;
    const data = dataScadenza(loginExpiresAt);
    return {
      stato: "OK",
      messaggio: `Sessione attiva (${authMethod})`,
      authMethod,
      loginExpiresAt: Number.isFinite(data) ? new Date(data).toISOString() : null,
    };
  } catch {
    return nonVerificabile;
  }
}

function verificaCredenziali(env, loginExpiresAt, now) {
  const data = [env.credential_expires_at, env.loginExpiresAt, env.CLAUDE_CREDENTIAL_EXPIRES_AT, loginExpiresAt]
    .map(dataScadenza).find(Number.isFinite);
  if (data === undefined) return null;
  const giorniRimanenti = Math.ceil((data - now) / MS_GIORNO);
  const stato = data - now <= 10 * MS_GIORNO ? "WARN" : "OK";
  const messaggio = data <= now ? "Credenziali scadute"
    : `Scadenza tra ${giorniRimanenti} giorni`;
  return { stato, scadenza: new Date(data).toISOString(), giorniRimanenti, messaggio };
}

function verificaHooksAgy(radice) {
  try {
    const config = JSON.parse(readFileSync(join(radice, ".agents", "hooks.json"), "utf8").replace(/^\uFEFF/, ""));
    if (!config || typeof config !== "object" || Array.isArray(config)) throw new TypeError();
    return { stato: "OK", messaggio: ".agents/hooks.json contiene un oggetto JSON valido" };
  } catch (err) {
    if (err.code === "ENOENT") return null;
    return { stato: "WARN", messaggio: ".agents/hooks.json non valido o illeggibile" };
  }
}

function verificaComando(avvia, nome, args, cwd, messaggi) {
  let esito;
  try {
    esito = avvia(nome, args, cwd);
  } catch {
    return { stato: "WARN", messaggio: messaggi.indisponibile };
  }
  if (esito?.status === 0) return { stato: "OK", messaggio: messaggi.ok };
  return { stato: "WARN", messaggio: esito?.status === 1 ? messaggi.fallito : messaggi.indisponibile };
}

function inventarioCodex(versione) {
  if (!versione || confrontaSemver(versione, VERSIONI_MINIME.codex) < 0) return null;
  const strutturato = ["--json", "--output-schema", "-o"];
  const v0180 = confrontaSemver(versione, "0.180.0") >= 0;
  return {
    versione,
    locale: {
      exec: [
        ...strutturato, "--skip-git-repo-check", "--thread-source", "--worktree", "--ephemeral", "--approve-for-me",
        ...(v0180 ? ["--effort", "--approvals-reviewer"] : []),
      ],
      resume: [...strutturato, "--skip-git-repo-check"],
      fork: [...strutturato, "--thread-source", "--worktree", "--ephemeral"],
      review: ["--json", "-o", "--uncommitted", "--base", "--commit", ...(v0180 ? ["--effort"] : [])],
    },
    remoto: { exec: ["--remote", "--json", "-o"], resume: ["--remote", "--json", "-o"] },
    cloud: confrontaSemver(versione, "0.175.0") >= 0
      ? { exec: ["--cloud", "--json"], resume: ["--cloud", "--json"] }
      : null,
  };
}

function controllaWorkspace(radice, env) {
  const stat = nome => statSync(join(radice, nome), { throwIfNoEntry: false });
  const attributi = stat(".gitattributes")?.isFile();
  const coord = stat(".coord")?.isDirectory();
  const agent = stat(".agent")?.isDirectory();
  const agents = stat(".agents")?.isDirectory();
  const electron = env.ELECTRON_RUN_AS_NODE === "1";
  const hooksAgy = verificaHooksAgy(radice);
  return {
    gitattributes: attributi
      ? { stato: "OK", messaggio: ".gitattributes presente" }
      : { stato: "WARN", messaggio: ".gitattributes assente, possibili differenze CRLF su Windows" },
    coord: coord
      ? { stato: "OK", messaggio: ".coord/ presente" }
      : { stato: "WARN", messaggio: ".coord/ assente" },
    agents: agents && !agent
      ? { stato: "OK", messaggio: ".agents/ presente" }
      : {
          stato: "WARN",
          messaggio: agent
            ? (agents ? ".agent/ e .agents/ coesistono" : ".agent/ presente, manca .agents/")
            : ".agents/ assente",
        },
    electron: electron
      ? { stato: "WARN", messaggio: "ELECTRON_RUN_AS_NODE=1" }
      : { stato: "OK", messaggio: "ELECTRON_RUN_AS_NODE disattivato" },
    ...(hooksAgy && { hooksAgy }),
  };
}

function verificaResumeClaude(claude) {
  if (!claude?.versione || confrontaSemver(claude.versione, "2.1.349") >= 0) return null;
  return {
    stato: "WARN",
    versione: claude.versione,
    consigliata: "2.1.349",
    messaggio: `Claude ${claude.versione} < 2.1.349: claude -p --resume dopo kill/interruzione può rieseguire tool o fallire su hook differiti; aggiorna a >= 2.1.349.`,
  };
}

function verificaHeadlessClaude(claude) {
  if (!claude?.versione) return null;
  if (confrontaSemver(claude.versione, "2.1.353") < 0) {
    return {
      stato: "WARN",
      versione: claude.versione,
      consigliata: "2.1.354",
      messaggio: `Claude ${claude.versione} < 2.1.353: --fallback-model in stream-json può fallire in alcuni scenari; consigliata >= 2.1.354.`,
    };
  }
  if (confrontaSemver(claude.versione, "2.1.353") === 0) {
    return {
      stato: "WARN",
      versione: claude.versione,
      consigliata: "2.1.354",
      messaggio: "Claude 2.1.353 ha una regressione nota su --json-schema in -p: aggiorna a >= 2.1.354.",
    };
  }
  return null;
}

export function eseguiPreflight({
  radice = process.cwd(),
  env = process.env,
  now = Date.now(),
  leggiVersione = nome => versioneDaCli(nome, env),
  avviaControllo = (nome, args, cwd, soloStdout) => comandoCli(nome, args, env, cwd, soloStdout),
} = {}) {
  const cli = Object.entries(VERSIONI_MINIME).map(([nome, minima]) => verificaCli(nome, minima, leggiVersione));
  const [claude, codex, agy] = cli;
  const authClaude = env.VIBE_SKIP_CLAUDE_CLI !== "1" && claude.stato !== "MISSING"
    ? verificaAuthClaude(avviaControllo, radice)
    : null;
  const authAgy = agy.versione && confrontaSemver(agy.versione, "1.5.28") >= 0
    ? verificaComando(avviaControllo, "agy", ["login", "--status"], radice, {
        ok: "Sessione attiva", fallito: "Sessione non attiva",
        indisponibile: "Stato della sessione non rilevabile",
      })
    : null;
  const pluginClaude = claude.stato !== "MISSING"
    ? verificaComando(avviaControllo, "claude", ["plugin", "validate", "."], PLUGIN_CLAUDE, {
        ok: "Validazione di claude-mod riuscita", fallito: "Validazione di claude-mod fallita",
        indisponibile: "Validazione di claude-mod non disponibile",
      })
    : null;
  return {
    cli, authClaude, authAgy, pluginClaude, capacitaCodex: inventarioCodex(codex.versione),
    credenzialiClaude: verificaCredenziali(env, authClaude?.loginExpiresAt, now),
    avvisoResumeClaude: verificaResumeClaude(claude),
    avvisoClaudeHeadless: verificaHeadlessClaude(claude),
    workspace: controllaWorkspace(radice, env),
  };
}

const USO = "Uso: node tools/preflight.mjs [--json|--help]";

export function eseguiCliPreflight(args, opzioni) {
  if (args.length === 1 && args[0] === "--help") return USO;
  const json = args.length === 1 && args[0] === "--json";
  if (args.length && !json) throw new Error(USO);
  const report = eseguiPreflight(opzioni);
  if (json) return JSON.stringify(report, null, 2);
  const righe = report.cli.map(({ nome, stato, versione, minima, messaggio }) =>
    `${nome} ${stato} (minimo ${minima}${versione ? `, rilevata ${versione}` : ""}) — ${messaggio}`);
  if (report.credenzialiClaude) {
    const { stato, messaggio, scadenza } = report.credenzialiClaude;
    righe.push(`Credenziali Claude ${stato} — ${messaggio} (${scadenza})`);
  }
  if (report.avvisoResumeClaude) {
    righe.push(`Resume Claude ${report.avvisoResumeClaude.stato} — ${report.avvisoResumeClaude.messaggio}`);
  }
  if (report.avvisoClaudeHeadless) {
    righe.push(`Headless Claude ${report.avvisoClaudeHeadless.stato} — ${report.avvisoClaudeHeadless.messaggio}`);
  }
  for (const [nome, esito] of [["Auth Claude", report.authClaude], ["Auth AGY", report.authAgy], ["Plugin Claude", report.pluginClaude]]) {
    if (esito) righe.push(`${nome} ${esito.stato} — ${esito.messaggio}`);
  }
  if (report.capacitaCodex) {
    const { versione, ...modi } = report.capacitaCodex;
    righe.push(`Capacità Codex per versione (${versione})`);
    for (const [modo, comandi] of Object.entries(modi)) {
      if (!comandi) continue;
      for (const [comando, flags] of Object.entries(comandi)) {
        righe.push(`  ${modo} ${comando} — ${flags.join(", ")}`);
      }
    }
  }
  righe.push(...Object.values(report.workspace).map(({ stato, messaggio }) => `${stato} — ${messaggio}`));
  return righe.join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    console.log(eseguiCliPreflight(process.argv.slice(2)));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
