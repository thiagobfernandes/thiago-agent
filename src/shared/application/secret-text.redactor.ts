const REDACTED = '[redacted]'

// Rede de segurança para texto que sai do processo (Trello, Slack, tbfernandes): tokens com formato conhecido não passam.
const SECRET_PATTERNS: readonly RegExp[] = [
  /\b(?:https?|postgres(?:ql)?):\/\/[^\s/@]+:[^\s/@]+@/gi,
  /["'](?:password|senha|secret|token|api[_-]?key)["']\s*:\s*["'][^"'\n]+["']/gi,
  /\bxox[abposr]-[A-Za-z0-9-]{10,}/g,
  /\bxapp-[A-Za-z0-9-]{10,}/g,
  /\b(?:ghp|gho|ghs|ghu|github_pat)_[A-Za-z0-9_]{20,}/g,
  /\bsk-(?:ant-)?[A-Za-z0-9_-]{20,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bTRELLO_KEY\s*[:=]\s*\S+/gi,
  /\bATTA[A-Za-z0-9]{20,}/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{16,}/g,
  /\b(?:password|senha|secret|token|api[_-]?key)\s*[:=]\s*\S+/gi,
  /\b[A-Z][A-Z0-9_]*(?:TOKEN|SECRET|API_KEY|TRELLO_KEY|PASSWORD)\s*=\s*\S+/g,
]

export function redactSecretText(text: string): string {
  return SECRET_PATTERNS.reduce((redactedText, secretPattern) => redactedText.replace(secretPattern, REDACTED), text)
}
