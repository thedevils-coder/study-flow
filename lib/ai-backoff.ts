export const MAX_AI_PROVIDER_RETRIES = 2;

export function newAiRequestId() {
  return `leo_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function parseRetryAfterMs(header: string | null | undefined) {
  if (!header) return undefined;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, 20_000);
  const date = Date.parse(header);
  if (!Number.isNaN(date)) return Math.min(Math.max(0, date - Date.now()), 20_000);
  return undefined;
}

export function retryDelayMs(attempt: number, retryAfterHeader?: string | null) {
  const fromHeader = parseRetryAfterMs(retryAfterHeader);
  if (fromHeader != null) return fromHeader;
  const base = 400 * 2 ** attempt;
  const jitter = Math.floor(Math.random() * 250);
  return Math.min(base + jitter, 8_000);
}

export function isAppQuotaError(code?: string | null, message?: string | null) {
  return code === 'rate_limited' || /today’s \d+-generation|today's \d+-generation|AI limit/i.test(message ?? '');
}

const RPM_HINT =
  /PerMinute|per[_ -]?minute|requests_per_minute|rate_limit_exceeded|RATE_LIMIT_EXCEEDED|retry[- ]after|please retry|try again in\s+\d/i;

const BILLING_QUOTA_HINT =
  /insufficient_quota|quota_limit_value"\s*:\s*"?0\b|GenerateRequestsPerDay|PerDayPerProject|daily[_ -]?quota|billing account|purchase additional quota|upgrade your (?:plan|quota)/i;

/**
 * Billing/plan exhaustion is not a short retry. Temporary RPM 429s often reuse
 * Gemini's generic "exceeded your current quota / billing details" sentence, so
 * that text alone is not treated as exhausted quota.
 */
export function isProviderBillingQuotaExhausted(input: {
  code?: string | null;
  message?: string | null;
}) {
  const code = input.code ?? '';
  const message = input.message ?? '';
  const text = `${code} ${message}`;
  if (/image_quota/i.test(code) || /Gemini image quota is used up/i.test(message)) return true;
  if (RPM_HINT.test(text)) return false;
  return /insufficient_quota/i.test(text) || BILLING_QUOTA_HINT.test(text);
}

export function isRetryableProviderStatus(input: {
  httpStatus?: number;
  code?: string | null;
  message?: string | null;
}) {
  if (isAppQuotaError(input.code, input.message)) return false;
  if (/image_quota|image_not_configured|not_configured|unauthenticated|payment_required|conversation_forbidden|invalid_request/i.test(input.code ?? '')) {
    return false;
  }
  if (isProviderBillingQuotaExhausted(input)) return false;
  if (input.httpStatus === 429 || input.httpStatus === 503 || input.httpStatus === 408 || input.httpStatus === 502 || input.httpStatus === 504) {
    return true;
  }
  return /unavailable|overloaded|try again later|resource_exhausted|temporar/i.test(input.message ?? '');
}

export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runWithProviderRetry<T>(
  work: (attempt: number) => Promise<T>,
  options?: {
    signal?: AbortSignal;
    hasPartial?: () => boolean;
    isRetryable?: (error: unknown) => boolean;
    retryAfter?: (error: unknown) => string | null | undefined;
    onEvent?: (event: string, details: Record<string, unknown>) => void;
  },
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= MAX_AI_PROVIDER_RETRIES; attempt++) {
    if (options?.signal?.aborted) {
      const error = new Error("Leo's response was interrupted. Please try again.");
      error.name = 'AbortError';
      throw error;
    }
    const started = Date.now();
    try {
      const result = await work(attempt);
      options?.onEvent?.('request_ok', { attempt, durationMs: Date.now() - started });
      return result;
    } catch (error) {
      lastError = error;
      options?.onEvent?.('request_failed', { attempt, durationMs: Date.now() - started });
      const retryable = options?.isRetryable?.(error) ?? false;
      if (!retryable || options?.hasPartial?.() || attempt >= MAX_AI_PROVIDER_RETRIES) {
        throw error;
      }
      const delay = retryDelayMs(attempt, options?.retryAfter?.(error));
      options?.onEvent?.('retry_wait', { attempt, delayMs: delay });
      await sleep(delay);
    }
  }
  throw lastError;
}
