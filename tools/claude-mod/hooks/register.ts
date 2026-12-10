/**
 * Claude Mod per Vibe Multiagent v4.0.0 — API Mod reale di Claude Code 2.1.337.
 *
 * Nessun import Node: tutto ciò che è fuori dal modulo passa da `$`
 * (`$.fs`, `$.env`, `$.ui.status`). La logica pura sta in `./guardrails.mjs`.
 *
 * Presidi:
 * 1. Gate pre-esecuzione su Bash e PowerShell (`tool.call` → `{ deny }`), fail-closed se il gate fallisce.
 * 2. Gate sui comandi shell delle skill (`classic.PreSkillShellCommand` → `{ block }`).
 * 3. Checkpoint post-esecuzione: `await next(e)` su Edit/Write/MultiEdit/NotebookEdit e, solo se
 *    l'esito è positivo, riga nel "Punto di ripresa" del task IN CORSO.
 * 4. Marker di compattazione (`session.compact`).
 * 5. Registro worktree (`vcs.isolate` / `vcs.release`) in `.coord/state/worktrees.json`.
 * 6. Riga di stato (`$.ui.status`) con sprint e task attivo.
 *
 * Override del Direttore: `DIRECTOR_OVERRIDE=1` nell'ambiente, oppure `.coord/DIRECTOR_OVERRIDE` /
 * `.coord/EMERGENCY_OVERRIDE` contenente `DIRECTOR_TOKEN` o la sua firma HMAC-SHA256.
 */

import type { EngineInterface, Register } from 'claude-code'
import {
  FILE_OVERRIDE,
  TOOL_MODIFICA,
  aggiungiWorktree,
  contenutoOverrideValido,
  esitoPositivo,
  estraiComandoShell,
  estraiTargetFile,
  formattaStato,
  inserisciRigaRipresa,
  parseRegistro,
  rigaCheckpoint,
  rigaCompact,
  rimuoviWorktree,
  scegliTaskAttivo,
  serializzaRegistro,
  valutaComando,
} from './guardrails.mjs'

type $ = EngineInterface
type FileTask = { name: string; content: string }

const DIR_TASKS = '.coord/tasks'
const FILE_SPRINT = '.coord/CURRENT_SPRINT.md'
const FILE_WORKTREES = '.coord/state/worktrees.json'

async function leggiSeEsiste($: $, path: string): Promise<string | null> {
  try {
    if (!(await $.fs.exists(path))) return null
    return await $.fs.read(path)
  } catch {
    return null
  }
}

async function leggiTasks($: $): Promise<FileTask[]> {
  try {
    if (!(await $.fs.exists(DIR_TASKS))) return []
    const voci = await $.fs.list(DIR_TASKS)
    const out: FileTask[] = []
    for (const v of voci) {
      if (v.kind !== 'file' || !v.name.endsWith('.md')) continue
      const content = await leggiSeEsiste($, `${DIR_TASKS}/${v.name}`)
      if (content !== null) out.push({ name: v.name, content })
    }
    return out
  } catch {
    return []
  }
}

async function overrideAttivo($: $): Promise<boolean> {
  if ((await $.env.get('DIRECTOR_OVERRIDE')) === '1') return true
  const token = await $.env.get('DIRECTOR_TOKEN')
  if (!token) return false
  for (const nome of FILE_OVERRIDE) {
    if (await contenutoOverrideValido(await leggiSeEsiste($, `.coord/${nome}`), token)) return true
  }
  return false
}

async function aggiornaStato($: $): Promise<void> {
  try {
    if (!(await $.fs.exists('.coord'))) return
    $.ui.status(formattaStato(await leggiSeEsiste($, FILE_SPRINT), await leggiTasks($)))
  } catch {}
}

async function aggiungiRigaRipresa($: $, riga: string): Promise<boolean> {
  try {
    const task = scegliTaskAttivo(await leggiTasks($), await $.env.get('TASK_ATTIVO'))
    if (!task) return false
    const nuovo = inserisciRigaRipresa(task.content, riga)
    if (nuovo === null) return false
    await $.fs.write(`${DIR_TASKS}/${task.name}`, nuovo)
    await aggiornaStato($)
    return true
  } catch {
    // I checkpoint falliscono in silenzio senza interrompere l'agente
    return false
  }
}

async function aggiornaRegistro($: $, muta: (raw: string | null) => string | null): Promise<void> {
  try {
    const nuovo = muta(await leggiSeEsiste($, FILE_WORKTREES))
    if (nuovo !== null) await $.fs.write(FILE_WORKTREES, nuovo)
  } catch {}
}

const gateFallito = ($: $) => ({ deny: `${$.plugin.name}: il gate guardrail ha avuto un errore; comando bloccato (fail-closed).` })

export const register: Register = on => {
  // 1. Gate pre-esecuzione sui tool shell
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const val = valutaComando(estraiComandoShell(e), false)
    if (!val.allowed && !(await overrideAttivo($))) return { deny: val.reason ?? 'Vietato dal protocollo Vibe Multiagent.' }
    return next(e)
  }).catch(($, e, next) => (next.called ? next(e) : gateFallito($)))

  on('tool.call', { tool: 'PowerShell' }, async ($, e, next) => {
    const val = valutaComando(estraiComandoShell(e), false)
    if (!val.allowed && !(await overrideAttivo($))) return { deny: val.reason ?? 'Vietato dal protocollo Vibe Multiagent.' }
    return next(e)
  }).catch(($, e, next) => (next.called ? next(e) : gateFallito($)))

  // 2. Gate sui comandi shell lanciati dalle skill
  on('classic.PreSkillShellCommand', async ($, e, next) => {
    const val = valutaComando(e.tool_input?.command, false)
    if (!val.allowed && !(await overrideAttivo($))) return { block: val.reason ?? 'Vietato dal protocollo Vibe Multiagent.' }
    return next(e)
  }).catch(($, e, next) => (next.called ? next(e) : { block: gateFallito($).deny }))

  // 3. Checkpoint post-esecuzione, solo su esito positivo
  on('tool.call', async ($, e, next) => {
    const r = await next(e)
    if (TOOL_MODIFICA.has(e.tool) && esitoPositivo(r)) {
      const target = estraiTargetFile(e)
      if (target) await aggiungiRigaRipresa($, rigaCheckpoint(target))
    }
    return r
  })

  // 4. Marker prima della compattazione del contesto
  on('session.compact', async ($, e, next) => {
    if (e.trigger !== 'precompute') {
      await aggiungiRigaRipresa($, rigaCompact({ trigger: e.trigger, sessionId: await $.session.id().catch(() => ''), agentId: e.agentId }))
    }
    return next(e)
  })

  // 5. Registro dei worktree
  on('vcs.isolate', async ($, e, next) => {
    const r = await next(e)
    if ('path' in r && typeof r.path === 'string') {
      const path = r.path
      await aggiornaRegistro($, raw => {
        const reg = aggiungiWorktree(parseRegistro(raw), { path, name: e.name, branch: r.branch ?? null })
        return reg ? serializzaRegistro(reg) : null
      })
    }
    return r
  })

  on('vcs.release', async ($, e, next) => {
    const r = await next(e)
    if (r.isReleased === true) {
      await aggiornaRegistro($, raw => {
        const reg = rimuoviWorktree(parseRegistro(raw), e.name, e.path)
        return reg ? serializzaRegistro(reg) : null
      })
    }
    return r
  })

  // 6. Riga di stato all'avvio della sessione
  on('session.start', async ($, e, next) => {
    const r = await next(e)
    await aggiornaStato($)
    return r
  })
}
