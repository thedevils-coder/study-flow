import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  isAppQuotaError,
  isProviderBillingQuotaExhausted,
  isRetryableProviderStatus,
  MAX_AI_PROVIDER_RETRIES,
  parseRetryAfterMs,
  retryDelayMs,
  runWithProviderRetry,
} from '@/lib/ai-backoff';
import { errorFromAiFailure, isRetryableAiError, RetryableAiError, userLeoError } from '@/lib/ai-errors';
import { logAppEvent } from '@/lib/diagnostics';
import { androidKeyboardAvoidanceInset } from '@/lib/keyboard-inset';
import { AccessError } from '@/lib/errors';

describe('Leo 429/503 retry and user-facing errors', () => {
  it('respects Retry-After and caps delay', () => {
    expect(parseRetryAfterMs('2')).toBe(2_000);
    expect(parseRetryAfterMs('999')).toBe(20_000);
    expect(retryDelayMs(0, '1')).toBe(1_000);
    expect(retryDelayMs(0)).toBeGreaterThanOrEqual(400);
    expect(retryDelayMs(8)).toBeLessThanOrEqual(8_000);
  });

  it('retries retryable 429/503 with a limit and does not retry quota or partial streams', async () => {
    expect(MAX_AI_PROVIDER_RETRIES).toBe(2);
    expect(isAppQuotaError('rate_limited', 'limit')).toBe(true);
    expect(isRetryableProviderStatus({ httpStatus: 429, code: 'rate_limited' })).toBe(false);
    expect(isRetryableProviderStatus({ httpStatus: 429, code: 'provider_error' })).toBe(true);
    expect(isRetryableProviderStatus({ httpStatus: 503, code: 'provider_error' })).toBe(true);
    expect(
      isRetryableProviderStatus({
        httpStatus: 429,
        code: 'provider_error',
        message: 'You exceeded your current quota, please check your plan and billing details. RESOURCE_EXHAUSTED',
      }),
    ).toBe(true);
    expect(
      isRetryableProviderStatus({
        httpStatus: 429,
        code: 'provider_error',
        message: 'RATE_LIMIT_EXCEEDED GenerateRequestsPerMinutePerProjectPerModel',
      }),
    ).toBe(true);
    expect(
      isRetryableProviderStatus({
        httpStatus: 429,
        code: 'insufficient_quota',
        message: 'You exceeded your current quota, please check your plan and billing details.',
      }),
    ).toBe(false);
    expect(
      isRetryableProviderStatus({
        httpStatus: 429,
        message: 'quota_limit": "GenerateRequestsPerDayPerProjectPerModel"',
      }),
    ).toBe(false);

    let attempts = 0;
    const ok = await runWithProviderRetry(
      async () => {
        attempts += 1;
        if (attempts < 3) throw new RetryableAiError('busy', { httpStatus: 429, retryAfter: '0' });
        return 'done';
      },
      {
        isRetryable: isRetryableAiError,
        retryAfter: (error) => (error instanceof RetryableAiError ? error.retryAfter : '0'),
      },
    );
    expect(ok).toBe('done');
    expect(attempts).toBe(3);

    let quotaAttempts = 0;
    await expect(
      runWithProviderRetry(
        async () => {
          quotaAttempts += 1;
          throw new AccessError("You've reached today's AI limit for your plan.");
        },
        { isRetryable: isRetryableAiError, retryAfter: () => '0' },
      ),
    ).rejects.toBeInstanceOf(AccessError);
    expect(quotaAttempts).toBe(1);

    let partialAttempts = 0;
    await expect(
      runWithProviderRetry(
        async () => {
          partialAttempts += 1;
          throw new RetryableAiError('stream cut', { httpStatus: 503, retryAfter: '0' });
        },
        {
          isRetryable: isRetryableAiError,
          hasPartial: () => true,
          retryAfter: () => '0',
        },
      ),
    ).rejects.toBeInstanceOf(RetryableAiError);
    expect(partialAttempts).toBe(1);
  });

  it('does not retry image quota or partial streams as a new generation', () => {
    const apology = errorFromAiFailure({
      httpStatus: 502,
      code: 'image_quota',
      message: 'Image generation is temporarily unavailable because this project’s Gemini image quota is used up. Leo text chat and PDFs still work. Please try again later.',
    });
    expect(isRetryableAiError(apology)).toBe(false);
    expect(userLeoError(apology)).toMatch(/Gemini image quota is used up/);
    expect(isProviderBillingQuotaExhausted({ code: 'image_quota', message: apology.message })).toBe(true);
    expect(
      isProviderBillingQuotaExhausted({
        message: 'You exceeded your current quota, please check your plan and billing details.',
      }),
    ).toBe(false);
    expect(
      isProviderBillingQuotaExhausted({
        code: 'insufficient_quota',
        message: 'You exceeded your current quota, please check your plan and billing details.',
      }),
    ).toBe(true);
    const providers = readFileSync(path.resolve(__dirname, '../supabase/functions/ai-generate/providers.ts'), 'utf8');
    expect(providers).toMatch(/isProviderBillingQuotaExhausted/);
    expect(providers).not.toMatch(/isGeminiQuotaError\(response\.status, errText\) &&/);
  });

  it('hides raw HTTP 429/503 from Leo chat copy', () => {
    expect(userLeoError(errorFromAiFailure({ httpStatus: 429, message: 'RESOURCE_EXHAUSTED HTTP 429' }))).toMatch(
      /lot of requests/i,
    );
    expect(userLeoError(errorFromAiFailure({ httpStatus: 503, message: 'unavailable HTTP 503' }))).toMatch(
      /temporarily unavailable/i,
    );
    expect(userLeoError(errorFromAiFailure({ httpStatus: 429, message: 'HTTP 429' }))).not.toMatch(/HTTP/);
  });
});

describe('forgot password entry points', () => {
  it('removes the login Forgot password action', () => {
    const signIn = readFileSync(path.resolve(__dirname, '../app/(auth)/sign-in.tsx'), 'utf8');
    const recover = readFileSync(path.resolve(__dirname, '../app/(auth)/recover.tsx'), 'utf8');
    expect(signIn).not.toMatch(/Forgot password/);
    expect(recover).toMatch(/Redirect/);
  });
});

describe('Leo Android keyboard avoidance', () => {
  it('pads by IME height only when the window did not already resize', () => {
    expect(
      androidKeyboardAvoidanceInset({ keyboardHeight: 320, windowHeightBefore: 800, windowHeightNow: 800 }),
    ).toBe(320);
    expect(
      androidKeyboardAvoidanceInset({ keyboardHeight: 320, windowHeightBefore: 800, windowHeightNow: 480 }),
    ).toBe(0);
    const leo = readFileSync(path.resolve(__dirname, '../app/leo.tsx'), 'utf8');
    expect(leo).toMatch(/androidKeyboardAvoidanceInset/);
    expect(leo).toMatch(/BannerAdSlot hidden=\{keyboardVisible\}/);
    expect(leo).not.toMatch(/endCoordinates\.height - insets\.bottom/);
  });
});

describe('safe diagnostic logging', () => {
  it('does not print tokens, keys, or prompt fields', () => {
    const lines: unknown[] = [];
    const original = console.log;
    console.log = (...args: unknown[]) => {
      lines.push(args);
    };
    try {
      logAppEvent('ai', 'probe', {
        authorization: 'Bearer secret',
        apiKey: 'AIza123',
        prompt: 'student question',
        status: 429,
        token: 'eyJabc.def.ghi',
      });
    } finally {
      console.log = original;
    }
    const serialized = JSON.stringify(lines);
    expect(serialized).toMatch(/429/);
    expect(serialized).not.toMatch(/Bearer secret/);
    expect(serialized).not.toMatch(/AIza123/);
    expect(serialized).not.toMatch(/student question/);
  });
});
