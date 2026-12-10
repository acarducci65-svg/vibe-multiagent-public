type Regola = readonly [RegExp, string]
type Valutazione = { allowed: boolean; reason?: string }
type FileTask = { name: string; content: string }
type VoceWorktree = { name: string; path: string | null; branch: string | null; createdAt: string }
type RegistroWorktree = { worktrees: VoceWorktree[] }

export const COMANDI_VIETATI: readonly Regola[]
export const TOOL_SHELL: ReadonlySet<string>
export const TOOL_MODIFICA: ReadonlySet<string>
export const LUNGHEZZA_MINIMA_TOKEN: number
export const CONTESTO_FIRMA_OVERRIDE: string
export const FILE_OVERRIDE: readonly string[]
export const REGEX_IN_CORSO: RegExp

export function valutaComando(cmd: unknown, overrideAttivo?: boolean): Valutazione
export function estraiComandoShell(e: unknown): string
export function estraiTargetFile(e: unknown): string
export function hmacSha256Hex(chiave: string, messaggio: string): Promise<string>
export function firmaOverride(token: string): Promise<string>
export function contenutoOverrideValido(contenuto: unknown, token: unknown): Promise<boolean>
export function scegliTaskAttivo(tasks: readonly FileTask[], taskAttivo?: string | null): FileTask | null
export function inserisciRigaRipresa(contenuto: string, riga: string): string | null
export function timestampIso(d?: Date): string
export function rigaCheckpoint(filePath: string, d?: Date): string
export function rigaCompact(meta?: { trigger?: unknown; sessionId?: unknown; agentId?: unknown }, d?: Date): string
export function esitoPositivo(r: unknown): boolean
export function formattaStato(sprintMd: string | null, tasks: readonly FileTask[]): string
export function parseRegistro(raw: string | null | undefined): RegistroWorktree
export function aggiungiWorktree(
  reg: RegistroWorktree,
  info: { path?: string | null; name?: string | null; branch?: string | null },
  d?: Date,
): RegistroWorktree | null
export function rimuoviWorktree(reg: RegistroWorktree, ...chiavi: Array<string | null | undefined>): RegistroWorktree | null
export function serializzaRegistro(reg: RegistroWorktree): string
