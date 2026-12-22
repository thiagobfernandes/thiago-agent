import { createHash } from 'node:crypto'

// Impressão digital do fato esquecido: dá para reconhecer o mesmo fato de novo sem guardar o que ele dizia.
export function buildFactFingerprint(account: string, scope: string, subject: string, statement: string): string {
  const normalized = [account, scope, subject, statement].map((part) => part.trim().toLowerCase().replace(/\s+/g, ' ')).join('|')
  return createHash('sha256').update(normalized).digest('hex')
}
