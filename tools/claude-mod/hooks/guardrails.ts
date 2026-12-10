/**
 * Logica pura dei guardrail Vibe Multiagent (nessun import Node, nessun `$`).
 *
 * Importata per path relativo sia dal Claude Mod (`./register.ts`, ambiente Mod
 * senza Node) sia dai test Node (`node --test`, type stripping nativo).
 * Unica fonte di verità per regex dei comandi vietati, parsing del task attivo,
 * formattazione della riga di stato e registro dei worktree.
 *
 * Solo sintassi TypeScript "erasable" (niente enum / namespace / parameter properties).
 */

export type Regola = readonly [RegExp, string]
export type Valutazione = { allowed: boolean; reason?: string }
export type VoceWorktree = { name: string; path: string | null; branch: string | null; createdAt: string }
export type RegistroWorktree = { worktrees: VoceWorktree[] }
export type FileTask = { name: string; content: string }

/** Regole dei comandi vietati (allineate a agy-gate.mjs / codex-gate). */
export const COMANDI_VIETATI: readonly Regola[] = [
  [/\bgit(\.exe)?\b.*\bpush\b/i, "git push è una pubblicazione: la autorizza il Direttore"],
  [/\b(npm|pnpm|yarn|bun)(\.cmd|\.exe|\.ps1|\.bat)?\s+(publish|deploy)\b/i, "pubblicazione di pacchetto"],
  [/\b(vercel|netlify|flyctl|fly|heroku|gcloud|aws|az)(\.cmd|\.exe|\.ps1|\.bat)?\b.*\b(deploy|publish|up)\b/i, "deploy verso un servizio esterno"],
  [/\b(prisma|knex|alembic|rails)(\.cmd|\.exe|\.ps1|\.bat)?\b.*\bmigrat/i, "migrazione di schema"],
  [/\b(npm|pnpm|yarn|bun)(\.cmd|\.exe|\.ps1|\.bat)?\b.*(-g\b|--global\b|\bglobal\s+add\b)/i, "installazione globale, fuori dal repository"],
  [/\b(curl|iwr|irm|wget)(\.exe)?\b[^|;]*\|\s*(ba)?sh\b/i, "scaricare ed eseguire uno script in un colpo solo"],
  [/\b(curl|iwr|irm|wget)(\.exe)?\b[^|;]*\|\s*(powershell|pwsh|iex)\b/i, "scaricare ed eseguire uno script in un colpo solo"],
  [/--dangerously-skip-permissions/i, "disattiva i permessi per conto del Direttore"],
  [/--dangerously-bypass-approvals/i, "disattiva le approvazioni per conto del Direttore"],
]

/** Tool shell intercettati (Claude Code: Bash e PowerShell; altri nomi per compatibilità con AGY). */
export const TOOL_SHELL: ReadonlySet<string> = new Set(["Bash", "bash", "PowerShell", "powershell", "pwsh", "run_command"])
/** Tool di modifica file che generano un checkpoint post-esecuzione. */
export const TOOL_MODIFICA: ReadonlySet<string> = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"])

/** Lunghezza minima del segreto DIRECTOR_TOKEN. */
export const LUNGHEZZA_MINIMA_TOKEN = 8
/** Contesto firmato con HMAC-SHA256 nel formato `AUTORIZZATO_DA_DIRETTORE:<hex>`. */
export const CONTESTO_FIRMA_OVERRIDE = "vibe-multiagent:director-override:v1"
/** File di override cercati in `.coord/`. */
export const FILE_OVERRIDE: readonly string[] = ["DIRECTOR_OVERRIDE", "EMERGENCY_OVERRIDE"]

const PREFISSO_MOTIVO = "Vietato dal protocollo Vibe Multiagent: "
const SUFFISSO_MOTIVO = ". Riservato al Direttore umano."

/**
 * Valuta un comando shell rispetto ai guardrail. Nessun accesso a env o disco:
 * l'override del Direttore va risolto dal chiamante e passato come booleano.
 */
export function valutaComando(cmd: unknown, overrideAttivo = false): Valutazione {
  if (typeof cmd !== "string" || !cmd) return { allowed: true }
  if (overrideAttivo) return { allowed: true }
  for (const [re, motivo] of COMANDI_VIETATI) {
    if (re.test(cmd)) return { allowed: false, reason: `${PREFISSO_MOTIVO}${motivo}${SUFFISSO_MOTIVO}` }
  }
  return { allowed: true }
}

/** Estrae la riga di comando da un evento di tool shell (Bash/PowerShell: command; run_command: CommandLine). */
export function estraiComandoShell(e: unknown): string {
  const o = e as Record<string, any> | null | undefined
  const fonti = [o, o?.input, o?.args, o?.toolInput, o?.tool_input]
  for (const f of fonti) {
    if (!f || typeof f !== "object") continue
    const v = f.command ?? f.CommandLine ?? f.commandLine ?? f.cmd
    if (typeof v === "string" && v) return v
  }
  return ""
}

/** Estrae il file bersaglio di un tool di modifica (Edit/Write: file_path; NotebookEdit: notebook_path). */
export function estraiTargetFile(e: unknown): string {
  const o = e as Record<string, any> | null | undefined
  const fonti = [o, o?.input, o?.toolInput, o?.tool_input]
  for (const f of fonti) {
    if (!f || typeof f !== "object") continue
    const v = f.file_path ?? f.notebook_path ?? f.path ?? f.filePath
    if (typeof v === "string" && v) return v
  }
  return ""
}

// ---------------------------------------------------------------------------
// Override firmato (HMAC-SHA256 costruito su SHA-256: crypto.subtle offre solo digest)
// ---------------------------------------------------------------------------

const enc = new TextEncoder()

async function sha256(dati: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", dati))
}

function concat(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length)
  out.set(a, 0)
  out.set(b, a.length)
  return out
}

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")

/** HMAC-SHA256 (RFC 2104) in esadecimale. */
export async function hmacSha256Hex(chiave: string, messaggio: string): Promise<string> {
  let k = enc.encode(chiave)
  if (k.length > 64) k = await sha256(k)
  const blocco = new Uint8Array(64)
  blocco.set(k)
  const ipad = blocco.map((x) => x ^ 0x36)
  const opad = blocco.map((x) => x ^ 0x5c)
  const interno = await sha256(concat(ipad, enc.encode(messaggio)))
  return hex(await sha256(concat(opad, interno)))
}

/** Contenuto da scrivere in `.coord/DIRECTOR_OVERRIDE` (strumento per il Direttore). */
export async function firmaOverride(token: string): Promise<string> {
  return `AUTORIZZATO_DA_DIRETTORE:${await hmacSha256Hex(String(token), CONTESTO_FIRMA_OVERRIDE)}`
}

function ugualeCostante(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/**
 * true solo se il contenuto di un file di override è il token del Direttore o la sua firma HMAC.
 * Senza token (o con token sotto la lunghezza minima) nessun contenuto concede l'override (fail-closed).
 */
export async function contenutoOverrideValido(contenuto: unknown, token: unknown): Promise<boolean> {
  if (typeof token !== "string" || token.length < LUNGHEZZA_MINIMA_TOKEN) return false
  if (typeof contenuto !== "string") return false
  const c = contenuto.trim()
  if (!c) return false
  return ugualeCostante(c, token) || ugualeCostante(c, await firmaOverride(token))
}

// ---------------------------------------------------------------------------
// Task attivo e "Punto di ripresa"
// ---------------------------------------------------------------------------

/** Riconosce `Stato: IN CORSO` anche nelle forme Markdown `- **Stato:** IN CORSO` o con backtick. */
export const REGEX_IN_CORSO = /^(?:[-*]\s+)?(?:\*\*)?Stato(?::\*\*|\*\*:|:)\s*`?IN CORSO`?\s*$/m

/** Sceglie il task attivo: TASK_ATTIVO se presente, altrimenti il primo (ordine alfabetico) IN CORSO. */
export function scegliTaskAttivo(tasks: readonly FileTask[], taskAttivo?: string | null): FileTask | null {
  const md = tasks.filter((t) => t.name.endsWith(".md")).slice().sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  const pulito = (taskAttivo ?? "").replace(/[^a-zA-Z0-9_-]/g, "")
  if (pulito) {
    const t = md.find((x) => x.name === `${pulito}.md`)
    if (t) return t
  }
  return md.find((t) => REGEX_IN_CORSO.test(t.content)) ?? null
}

/** Inserisce `riga` in testa alla sezione "## Punto di ripresa". null se la sezione manca. */
export function inserisciRigaRipresa(contenuto: string, riga: string): string | null {
  const re = /(## Punto di ripresa\s*\n)([\s\S]*?)(?=\n## |\n*$)/i
  if (!re.test(contenuto)) return null
  return contenuto.replace(re, (_m, header: string, body: string) => `${header}${riga}\n${body}`)
}

export const timestampIso = (d: Date = new Date()) => d.toISOString().replace(/\.\d{3}Z$/, "Z")

const unaRiga = (s: unknown) => String(s ?? "").replace(/[\r\n]+/g, " ").trim()

export function rigaCheckpoint(filePath: string, d?: Date): string {
  return `- Fatti: ${timestampIso(d)} - modificato: ${unaRiga(filePath).replace(/\\/g, "/")}`
}

export function rigaCompact(meta: { trigger?: unknown; sessionId?: unknown; agentId?: unknown } = {}, d?: Date): string {
  let riga = `- Fatti: ${timestampIso(d)} - PreCompact: contesto compattato`
  const trigger = unaRiga(meta.trigger)
  const sessione = unaRiga(meta.sessionId)
  const agente = unaRiga(meta.agentId)
  if (trigger) riga += ` (trigger: ${trigger})`
  if (sessione) riga += ` [sessione: ${sessione}]`
  if (agente) riga += ` [agente: ${agente}]`
  return riga
}

/** true se il risultato di `next(e)` su tool.call è un successo (né deny né errore). */
export function esitoPositivo(r: unknown): boolean {
  const o = r as Record<string, any> | null | undefined
  if (!o || typeof o !== "object") return false
  return o.deny === undefined && o.isError !== true
}

// ---------------------------------------------------------------------------
// Riga di stato
// ---------------------------------------------------------------------------

export function formattaStato(sprintMd: string | null, tasks: readonly FileTask[]): string {
  const m = sprintMd?.match(/Sprint\s+(\d+)/i)
  const sprint = m?.[1] ?? "1"
  const attivo = tasks
    .filter((t) => t.name.endsWith(".md"))
    .slice()
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .find((t) => REGEX_IN_CORSO.test(t.content))
  let taskId = "In attesa"
  if (attivo) {
    const id = attivo.content.match(/^ID:\s*([A-Za-z0-9_-]+)/im)
    taskId = id?.[1] ?? attivo.name.replace(/\.md$/, "")
  }
  return `[VIBE] Sprint ${sprint} | Task: ${taskId} | Control Room: .coord/dashboard.html`
}

// ---------------------------------------------------------------------------
// Registro worktree (.coord/state/worktrees.json)
// ---------------------------------------------------------------------------

const normPath = (p: string) => String(p).replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase()

export function parseRegistro(raw: string | null | undefined): RegistroWorktree {
  try {
    const dati = JSON.parse(String(raw))
    if (dati && Array.isArray(dati.worktrees)) return dati
  } catch {}
  return { worktrees: [] }
}

/** Upsert di un worktree (per path, o per nome se path assente). null se mancano path e nome. */
export function aggiungiWorktree(
  reg: RegistroWorktree,
  info: { path?: string | null; name?: string | null; branch?: string | null },
  d?: Date,
): RegistroWorktree | null {
  const path = info?.path ? String(info.path).replace(/\\/g, "/") : ""
  const name = info?.name ? String(info.name) : path.split("/").filter(Boolean).pop() ?? ""
  if (!path && !name) return null
  const voce: VoceWorktree = { name, path: path || null, branch: info?.branch ? String(info.branch) : null, createdAt: timestampIso(d) }
  const worktrees = reg.worktrees.slice()
  const i = worktrees.findIndex((w) => (voce.path && w.path && normPath(w.path) === normPath(voce.path)) || (!voce.path && w.name === voce.name))
  const esistente = i >= 0 ? worktrees[i] : undefined
  if (esistente) worktrees[i] = { ...esistente, ...voce, createdAt: esistente.createdAt ?? voce.createdAt }
  else worktrees.push(voce)
  return { ...reg, worktrees }
}

/** Rimuove per nome o path. null se nessuna voce corrisponde. */
export function rimuoviWorktree(reg: RegistroWorktree, ...chiavi: Array<string | null | undefined>): RegistroWorktree | null {
  const ks = chiavi.filter((k): k is string => typeof k === "string" && k.length > 0)
  if (!ks.length) return null
  const worktrees = reg.worktrees.filter((w) => !ks.some((k) => w.name === k || (w.path && normPath(w.path) === normPath(k))))
  return worktrees.length === reg.worktrees.length ? null : { ...reg, worktrees }
}

export const serializzaRegistro = (reg: RegistroWorktree) => JSON.stringify(reg, null, 2) + "\n"
