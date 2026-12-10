// Shim di compatibilità (Mod v4). Il modulo caricato da Claude Code è ./register.ts (vedi hooks.json).
// Questo file esiste solo perché telemetry.mjs (S-3) controlla ancora claude-mod/hooks/register.js:
// da rimuovere quando P0-3 sposta la salute del Mod sull'esito di `claude plugin validate`.
export { register } from './register.ts'
