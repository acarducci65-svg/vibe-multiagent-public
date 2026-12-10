import { execFileSync } from "node:child_process";
import { strict as assert } from "node:assert";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

const __dirname = import.meta.dirname ?? dirname(fileURLToPath(import.meta.url));

function eseguiHook(payload, cliArgs = [], extraEnv = {}) {
  const env = { ...process.env, VIBE_ANTHROPIC_QUOTA: "0", ...extraEnv };
  if (!Object.hasOwn(extraEnv, "VIBE_MOCK_QUOTA_PAYLOAD")) delete env.VIBE_MOCK_QUOTA_PAYLOAD;
  return JSON.parse(execFileSync(process.execPath, ["../agy-quota-banner.mjs", ...cliArgs], {
    cwd: __dirname,
    encoding: "utf8",
    input: JSON.stringify(payload),
    env,
  }));
}

// 1. SessionStart via hookEventName: inietta il bootstrap statico del ruolo in formato systemMessage AGY 2.0
const rSessionEvent = eseguiHook({ hookEventName: "SessionStart", workspacePaths: ["C:/dev/x"] });
assert.ok(Array.isArray(rSessionEvent.injectSteps) && rSessionEvent.injectSteps.length === 1, "SessionStart deve iniettare 1 step");
assert.equal(rSessionEvent.injectSteps[0].ephemeralMessage, undefined, "ephemeralMessage deprecato non deve più essere emesso");
assert.match(
  rSessionEvent.injectSteps[0].systemMessage?.systemMessage ?? "",
  /\[PROTOCOLLO MULTI-AGENTE ATTIVO\]/,
  "manca il banner statico del protocollo su SessionStart"
);

// 2. SessionStart via flag CLI --event SessionStart con fallback p.cwd
const rSessionCli = eseguiHook({ workspacePaths: [], cwd: "C:/dev/x" }, ["--event", "SessionStart"]);
assert.equal(rSessionCli.injectSteps.length, 1);
assert.match(rSessionCli.injectSteps[0].systemMessage?.systemMessage ?? "", /\[PROTOCOLLO MULTI-AGENTE ATTIVO\]/);

// 3. PreInvocation senza alert quota (quota disabilitata): nessuno step iniettato
const rPreDisabled = eseguiHook(
  { hookEventName: "PreInvocation", invocationNum: 2, initialNumSteps: 5, workspacePaths: ["C:/dev/x"] },
  ["--event", "PreInvocation"]
);
assert.deepEqual(rPreDisabled.injectSteps, [], "PreInvocation senza alert quota non deve ripetere il promemoria statico");

// 4. PreInvocation con quota sotto soglia (< 70%): nessuno step iniettato
const rPreLow = eseguiHook(
  { hookEventName: "PreInvocation", invocationNum: 3, initialNumSteps: 8, workspacePaths: ["C:/dev/x"] },
  ["--event", "PreInvocation"],
  { VIBE_MOCK_QUOTA_PAYLOAD: JSON.stringify({ ok: true, source: "live", fiveHourPct: 40, sevenDayPct: 50, resetsAt: "2026-12-10T18:00:00Z" }) }
);
assert.deepEqual(rPreLow.injectSteps, [], "PreInvocation con quota sotto 70% non deve emettere alert");

// 5. PreInvocation con quota 5h >= 85%: emette systemMessage + metadata.user_markdown
const rPreWarn = eseguiHook(
  { hookEventName: "PreInvocation", invocationNum: 4, initialNumSteps: 10, workspacePaths: ["C:/dev/x"] },
  ["--event", "PreInvocation"],
  { VIBE_MOCK_QUOTA_PAYLOAD: JSON.stringify({ ok: true, source: "live", fiveHourPct: 88, sevenDayPct: 72, resetsAt: "2026-12-10T18:00:00Z" }) }
);
assert.equal(rPreWarn.injectSteps.length, 1, "PreInvocation con quota 88% deve iniettare 1 alert");
assert.equal(rPreWarn.injectSteps[0].ephemeralMessage, undefined, "ephemeralMessage deprecato non deve più essere emesso");
assert.match(rPreWarn.injectSteps[0].systemMessage?.systemMessage ?? "", /\[QUOTA ANTHROPIC\].*88%/);
assert.match(rPreWarn.injectSteps[0].systemMessage?.metadata?.user_markdown ?? "", /\[QUOTA ANTHROPIC\].*88%/);
assert.doesNotMatch(rPreWarn.injectSteps[0].systemMessage?.systemMessage ?? "", /\[PROTOCOLLO MULTI-AGENTE ATTIVO\]/);

// 6. PreInvocation con quota 7 giorni >= 95%: STOP SETTIMANALE
const rPreStop = eseguiHook(
  { hookEventName: "PreInvocation", invocationNum: 5, initialNumSteps: 12, workspacePaths: ["C:/dev/x"] },
  [],
  { VIBE_MOCK_QUOTA_PAYLOAD: JSON.stringify({ ok: true, source: "live", fiveHourPct: 30, sevenDayPct: 96, resetsAt: "2026-12-12T00:00:00Z" }) }
);
assert.equal(rPreStop.injectSteps.length, 1);
assert.match(rPreStop.injectSteps[0].systemMessage?.systemMessage ?? "", /STOP SETTIMANALE.*96%/);

console.log("agy-quota-banner: 6 collaudi superati (SessionStart + PreInvocation systemMessage AGY 2.0)");
