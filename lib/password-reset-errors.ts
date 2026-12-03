import { userFacingError } from '@/lib/errors';

export function isRedirectUrlError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error ?? '');
  const code = error && typeof error === 'object' && 'code' in error ? String((error as { code?: string }).code ?? '') : '';
  return /redirect|whitelist|allow list|not allowed|invalid.*url/i.test(`${code} ${message}`);
}

export function isResetRateLimitError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /rate limit|too many|over_email_send_rate/i.test(message);
}

export function formatPasswordResetError(error: unknown) {
  if (isRedirectUrlError(error)) {
    return 'Unable to send a reset email because the recovery link is not allowed on this project yet. Add studyflow://reset-password and studyflow:// to Supabase Auth redirect URLs.';
  }
  if (isResetRateLimitError(error)) {
    return 'Too many reset emails were requested. Wait a few minutes and try again.';
  }
  return userFacingError(error, 'Unable to send a reset email. Check your connection and try again.');
}

export function supabaseErrorCode(error: unknown) {
  if (!error || typeof error !== 'object') return '';
  const code = (error as { code?: unknown; status?: unknown }).code ?? (error as { status?: unknown }).status;
  return code == null ? '' : String(code);
}
