import { isAppQuotaError, isRetryableProviderStatus } from '@/lib/ai-backoff';
import { geminiImageQuotaMessage } from '@/lib/ai-provider';
import { AccessError, ConfigurationError } from '@/lib/errors';

export class RetryableAiError extends Error {
  httpStatus?: number;
  code?: string;
  retryAfter?: string | null;

  constructor(
    message: string,
    extra?: { httpStatus?: number; code?: string; retryAfter?: string | null },
  ) {
    super(message);
    this.name = 'RetryableAiError';
    this.httpStatus = extra?.httpStatus;
    this.code = extra?.code;
    this.retryAfter = extra?.retryAfter;
  }
}

export function stripHttpStatusLabels(message: string) {
  return message
    .replace(/\s*[—-]\s*HTTP \d{3}\b/gi, '')
    .replace(/\s*\(HTTP \d{3}(?:, [^)]+)?\)/gi, '')
    .replace(/\bHTTP \d{3}\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function friendlyLeoMessage(input: { httpStatus?: number; code?: string; message?: string }) {
  const apology = geminiImageQuotaMessage();
  if (input.code === 'image_quota' || /Gemini image quota is used up/i.test(input.message ?? '')) {
    return apology;
  }
  const message = stripHttpStatusLabels(input.message ?? '');
  if (isAppQuotaError(input.code, message)) {
    return message || "You've reached today's AI limit for your plan. Please try again tomorrow.";
  }
  if (input.httpStatus === 429) {
    return 'Leo is getting a lot of requests right now. Please wait a moment and try again.';
  }
  if (input.httpStatus === 503 && !/not_configured|not deployed|not configured/i.test(`${input.code ?? ''} ${input.message ?? ''}`)) {
    return 'Leo is temporarily unavailable. Please try again in a moment.';
  }
  return message || "Leo couldn't complete that request. Please try again.";
}

export function errorFromAiFailure(input: {
  httpStatus?: number;
  code?: string;
  message: string;
  retryAfter?: string | null;
}) {
  const code = input.code ?? '';
  if (code === 'image_quota' || /Gemini image quota is used up/i.test(input.message)) {
    return new Error(geminiImageQuotaMessage());
  }
  const message = friendlyLeoMessage(input);

  if (
    input.httpStatus === 401 ||
    input.httpStatus === 403 ||
    code === 'unauthenticated' ||
    code === 'conversation_forbidden' ||
    input.httpStatus === 402 ||
    code === 'payment_required' ||
    isAppQuotaError(code, input.message)
  ) {
    return new AccessError(message);
  }

  if (
    /not_configured|missing_relation|NOT_FOUND/i.test(code) ||
    /not deployed|not configured/i.test(input.message)
  ) {
    return new ConfigurationError(stripHttpStatusLabels(input.message) || message);
  }

  if (isRetryableProviderStatus({ httpStatus: input.httpStatus, code, message: input.message })) {
    return new RetryableAiError(message, {
      httpStatus: input.httpStatus,
      code,
      retryAfter: input.retryAfter,
    });
  }

  return new Error(message);
}

export function isAbortLikeError(error: unknown) {
  if (!error || typeof error !== 'object') return false;
  const value = error as { name?: string; message?: string };
  return value.name === 'AbortError' || /aborted|aborterror/i.test(value.message || '');
}

export function isRetryableAiError(error: unknown) {
  return error instanceof RetryableAiError;
}

export function userLeoError(error: unknown) {
  if (error instanceof RetryableAiError) return error.message;
  if (error instanceof AccessError || error instanceof ConfigurationError) {
    return stripHttpStatusLabels(error.message);
  }
  if (isAbortLikeError(error)) {
    return "Leo's response was interrupted. Please try again.";
  }
  if (error instanceof TypeError && /network|fetch|failed/i.test(error.message)) {
    return "Leo couldn't complete that request. Please try again.";
  }
  if (error instanceof Error && error.message.trim()) return stripHttpStatusLabels(error.message);
  return "Leo couldn't complete that request. Please try again.";
}
