const SECRET_RE = /api[_-]?key|token|password|authorization|secret|prompt|email/i;

function sanitizeValue(value: unknown): unknown {
  if (typeof value === 'string') {
    return value
      .replace(/sk-[A-Za-z0-9_-]+/g, '[redacted]')
      .replace(/AIza[A-Za-z0-9_-]+/g, '[redacted]')
      .replace(/goog_[A-Za-z0-9_-]+/g, 'goog_[redacted]')
      .replace(/appl_[A-Za-z0-9_-]+/g, 'appl_[redacted]')
      .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[redacted]')
      .slice(0, 180);
  }
  if (typeof value === 'number' || typeof value === 'boolean' || value == null) return value;
  return undefined;
}

export function logAppEvent(scope: string, event: string, details?: Record<string, unknown>) {
  const safe: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(details ?? {})) {
    if (SECRET_RE.test(key)) continue;
    const sanitized = sanitizeValue(value);
    if (sanitized !== undefined) safe[key] = sanitized;
  }
  console.log(`[StudyFlow:${scope}] ${event}`, safe);
}
