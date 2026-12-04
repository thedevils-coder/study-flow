import { AccessError, ConfigurationError, isMissingRelationError } from '@/lib/errors';
import { generationBelongsToUser } from '@/lib/leo-isolation';
import { sanitizeArtifacts } from '@/lib/ai-artifacts';
import { packConversation } from '@/lib/ai-context';
import { MAX_AI_PROVIDER_RETRIES, newAiRequestId, runWithProviderRetry } from '@/lib/ai-backoff';
import { errorFromAiFailure, isAbortLikeError, isRetryableAiError, RetryableAiError } from '@/lib/ai-errors';
import { logAppEvent } from '@/lib/diagnostics';
import { formatGeminiProviderError } from '@/lib/ai-provider';
import { parseFunctionsInvokeFailure } from '@/lib/functions-error';
import { canUseKind, dailyAiLimit, getTier } from '@/lib/entitlements';
import { sanitizeSources } from '@/lib/ai-sources';
import { applySseEvents, parseSseBuffer } from '@/lib/ai-sse';
import { startOfUtcDay } from '@/lib/ai-usage';
import { publicConfig } from '@/lib/config';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';
import { parseSchedule } from '@/lib/schedule';
import type {
  AiAttachment,
  ChatMessage,
  DetailLevel,
  GenerateFailure,
  GenerateSuccess,
} from '@/lib/ai-types';
import type { AiActivity, AiKind, UserSession } from '@/types';

type GenerationRow = {
  id: string;
  user_id: string;
  kind: AiKind;
  prompt: string;
  result_text: string | null;
  result_meta: Record<string, unknown> | null;
  created_at: string;
  status?: string | null;
};

const mapActivity = (row: GenerationRow): AiActivity => ({
  id: row.id,
  userId: row.user_id,
  kind: row.kind,
  prompt: row.prompt,
  resultText: row.result_text ?? '',
  summary: summarize(row.result_text ?? ''),
  createdAt: row.created_at,
  relatedFeature: featureFor(row.kind),
});

function summarize(text: string) {
  const compact = text.replace(/\s+/g, ' ').trim();
  if (compact.length <= 140) return compact;
  return `${compact.slice(0, 137)}...`;
}

function featureFor(kind: AiKind) {
  if (kind === 'leo') return 'Leo';
  if (kind === 'schedule') return 'AI Schedule Maker';
  return 'AI Meter';
}

export type GenerateResult = {
  id: string;
  text: string;
  kind: AiKind;
  usage?: { remaining: number; limit: number; used?: number };
};

function asSuccess(payload: Record<string, unknown>): GenerateSuccess {
  const text = String(payload.answer ?? payload.text ?? '').trim();
  return {
    success: true,
    id: String(payload.id ?? ''),
    text,
    kind: (payload.kind as AiKind) || 'leo',
    answer: text,
    responseType: (payload.responseType as GenerateSuccess['responseType']) || 'answer',
    detailLevel: (payload.detailLevel as DetailLevel) || 'balanced',
    grounded: Boolean(payload.grounded),
    sources: sanitizeSources(payload.sources),
    artifacts: sanitizeArtifacts(payload.artifacts),
    usage:
      payload.usage && typeof payload.usage === 'object'
        ? {
            remaining: Number((payload.usage as { remaining?: number }).remaining) || 0,
            limit: Number((payload.usage as { limit?: number }).limit) || 0,
            used: Number((payload.usage as { used?: number }).used) || 0,
          }
        : undefined,
    provider: typeof payload.provider === 'string' ? payload.provider : undefined,
    model: typeof payload.model === 'string' ? payload.model : undefined,
  };
}

async function throwInvokeError(error: unknown, data: unknown): Promise<never> {
  const parsed = await parseFunctionsInvokeFailure({ error, data });
  throw errorFromAiFailure(parsed);
}

export const LEO_REQUEST_TIMEOUT_MS = 90_000;

function throwIfAborted(signal?: AbortSignal) {
  if (!signal?.aborted) return;
  const error = new Error("Leo's response was interrupted. Please try again.");
  error.name = 'AbortError';
  throw error;
}

async function readSse(
  response: Response,
  handlers: {
    onDelta?: (text: string) => void;
    onStatus?: (label: string) => void;
    signal?: AbortSignal;
  },
): Promise<GenerateSuccess> {
    const failFromPayload = (data: Record<string, unknown>, status?: number): never => {
    const details = data.details && typeof data.details === 'object' ? (data.details as Record<string, unknown>) : null;
    const code = typeof data.code === 'string' ? data.code : undefined;
    const generic =
      (typeof data.error === 'string' && data.error) ||
      (typeof data.message === 'string' && data.message) ||
      "Leo couldn't complete that request. Please try again.";
    throw errorFromAiFailure({
      httpStatus: code === 'image_quota' ? 502 : status,
      code,
      message:
        code === 'image_quota'
          ? generic
          : formatGeminiProviderError(generic, {
              httpStatus: typeof details?.httpStatus === 'number' ? details.httpStatus : status,
              message: typeof details?.message === 'string' ? details.message : undefined,
            }),
    });
  };

  const acc = { done: null as GenerateSuccess | null };
  const consumeEvents = (events: ReturnType<typeof parseSseBuffer>['events']) => {
    applySseEvents(events, {
      onDelta: handlers.onDelta,
      onStatus: handlers.onStatus,
      onError: (data) => failFromPayload(data, response.status),
      onDone: (data) => {
        acc.done = asSuccess(data);
      },
    });
  };

  const body = response.body;
  if (!body) {
    const text = await response.text();
    consumeEvents(parseSseBuffer(`${text}\n\n`).events);
    if (acc.done) return acc.done;
    throw errorFromAiFailure({
      httpStatus: response.status,
      message: text.slice(0, 240) || "Leo couldn't complete that request. Please try again.",
    });
  }

  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      throwIfAborted(handlers.signal);
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parsed = parseSseBuffer(buffer);
      buffer = parsed.rest;
      consumeEvents(parsed.events);
    }
    if (buffer.trim()) {
      consumeEvents(parseSseBuffer(`${buffer}\n\n`).events);
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  }
  if (!acc.done) {
    throwIfAborted(handlers.signal);
    throw new Error("Leo couldn't complete that request. Please try again.");
  }
  return acc.done;
}

function withTimeoutSignal(external?: AbortSignal, timeoutMs = LEO_REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    const error = new Error("Leo took too long to respond. Please try again.");
    error.name = 'AbortError';
    controller.abort(error);
  }, timeoutMs);
  const onAbort = () => controller.abort(external?.reason);
  if (external) {
    if (external.aborted) {
      controller.abort(external.reason);
    } else {
      external.addEventListener('abort', onAbort, { once: true });
    }
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      external?.removeEventListener('abort', onAbort);
    },
  };
}

export const aiService = {
  async history(userId: string, limit = 50) {
    if (!isSupabaseConfigured) return [] as AiActivity[];
    const { data, error } = await getSupabase()
      .from('ai_generations')
      .select('id,user_id,kind,prompt,result_text,result_meta,created_at,status')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) {
      if (isMissingRelationError(error) || /status|PGRST204|42703/i.test(error.message)) {
        const fallback = await getSupabase()
          .from('ai_generations')
          .select('id,user_id,kind,prompt,result_text,result_meta,created_at')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(limit);
        if (fallback.error) {
          if (isMissingRelationError(fallback.error)) return [] as AiActivity[];
          throw fallback.error;
        }
        return ((fallback.data ?? []) as GenerationRow[]).map(mapActivity);
      }
      throw error;
    }
    return ((data ?? []) as GenerationRow[])
      .filter((row) => !row.status || row.status === 'success')
      .map(mapActivity);
  },

  async usageToday(userId: string, tierLimit: number) {
    if (!isSupabaseConfigured) return { used: 0, limit: tierLimit, remaining: tierLimit };
    const start = startOfUtcDay().toISOString();
    const counted = await getSupabase()
      .from('ai_generations')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .gte('created_at', start)
      .eq('status', 'success');
    const result =
      counted.error && /status|PGRST204|42703/i.test(counted.error.message)
        ? await getSupabase()
            .from('ai_generations')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', userId)
            .gte('created_at', start)
        : counted;
    if (result.error) {
      if (isMissingRelationError(result.error)) return { used: 0, limit: tierLimit, remaining: tierLimit };
      throw result.error;
    }
    const used = result.count ?? 0;
    return { used, limit: tierLimit, remaining: Math.max(0, tierLimit - used) };
  },

  async get(id: string, userId: string) {
    if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');
    if (!userId) throw new AccessError('This AI result is no longer available.');
    const { data, error } = await getSupabase()
      .from('ai_generations')
      .select('id,user_id,kind,prompt,result_text,result_meta,created_at')
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;
    if (!data || !generationBelongsToUser(data as GenerationRow, userId)) {
      throw new AccessError('This AI result is no longer available.');
    }
    return mapActivity(data as GenerationRow);
  },

  async remove(id: string) {
    if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');
    const { error } = await getSupabase().from('ai_generations').delete().eq('id', id);
    if (error) throw error;
  },

  async generate(input: {
    session: UserSession;
    kind: AiKind;
    prompt: string;
    context?: Record<string, unknown>;
    messages?: Array<{ role: 'user' | 'assistant'; content: string }>;
    attachments?: AiAttachment[];
    detailLevel?: DetailLevel;
  }): Promise<GenerateResult> {
    const prompt = input.prompt.trim();
    if (!prompt) throw new Error('Enter a prompt first.');
    if (!isSupabaseConfigured) throw new ConfigurationError('Supabase is not configured.');

    const tier = getTier(input.session);
    if (!canUseKind(tier, input.kind)) {
      throw new AccessError(
        input.kind === 'schedule' || input.kind === 'flashcards' || input.kind === 'quiz'
          ? 'This tool is included with Study Flow Pro.'
          : 'Sign in to use AI Meter on the free Basic plan.',
      );
    }

    return await runWithProviderRetry(async () => {
      const { data, error } = await getSupabase().functions.invoke('ai-generate', {
        body: {
          kind: input.kind,
          prompt,
          context: input.context ?? null,
          messages: input.messages ?? [],
          attachments: input.attachments ?? [],
          detailLevel: input.detailLevel,
          stream: false,
        },
      });

      if (error) {
        await throwInvokeError(error, data);
      }

      const payload = (data ?? {}) as Record<string, unknown>;
      if (payload.success === false || payload.error) {
        throw errorFromAiFailure({
          httpStatus: typeof payload.status === 'number' ? payload.status : undefined,
          code: typeof payload.code === 'string' ? payload.code : undefined,
          message: String(payload.error || 'Unable to generate a response.'),
        });
      }
      const success = asSuccess(payload);
      return { id: success.id, text: success.text, kind: success.kind, usage: success.usage };
    }, {
      isRetryable: isRetryableAiError,
      retryAfter: (error) => (error instanceof RetryableAiError ? error.retryAfter : undefined),
      onEvent: (event, details) => logAppEvent('ai', event, { ...details, kind: input.kind }),
    });
  },

  async chat(input: {
    session: UserSession;
    prompt: string;
    history: ChatMessage[];
    attachments?: AiAttachment[];
    detailLevel?: DetailLevel;
    conversationId?: string;
    context?: Record<string, unknown>;
    signal?: AbortSignal;
    onDelta?: (text: string) => void;
    onStatus?: (label: string) => void;
  }): Promise<GenerateSuccess> {
    const prompt = input.prompt.trim();
    if (!prompt) throw new Error('Enter a prompt first.');
    if (!isSupabaseConfigured) throw new ConfigurationError('Supabase is not configured.');

    const tier = getTier(input.session);
    if (!canUseKind(tier, 'leo')) {
      throw new AccessError('Sign in to use Leo on the free Basic plan.');
    }

    const packed = packConversation(input.history, prompt);
    const supabase = getSupabase();
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    if (!accessToken) throw new AccessError('Sign in required.');

    const body = {
      kind: 'leo' as const,
      prompt,
      messages: packed.messages.slice(0, -1),
      attachments: (input.attachments ?? []).slice(0, 2),
      detailLevel: input.detailLevel,
      conversationId: input.conversationId ?? null,
      context: input.context ?? null,
      stream: true,
    };

    const timeout = withTimeoutSignal(input.signal);
    let receivedDelta = false;
    const requestId = newAiRequestId();
    try {
      return await runWithProviderRetry(async () => {
        let response: Response;
        try {
          response = await fetch(`${publicConfig.supabaseUrl}/functions/v1/ai-generate`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              apikey: publicConfig.supabasePublishableKey,
              'Content-Type': 'application/json',
              Accept: 'text/event-stream',
              'x-request-id': requestId,
            },
            body: JSON.stringify(body),
            signal: timeout.signal,
          });
        } catch (error) {
          if (isAbortLikeError(error)) {
            const aborted = new Error(
              input.signal?.aborted
                ? "Leo's response was interrupted. Please try again."
                : 'Leo took too long to respond. Please try again.',
            );
            aborted.name = 'AbortError';
            throw aborted;
          }
          if (error instanceof TypeError) {
            throw new Error("Leo couldn't complete that request. Please try again.");
          }
          throw error;
        }

        const retryAfter = response.headers.get('retry-after');
        const failFromJson = async (): Promise<never> => {
          const data = await response.json().catch(() => ({ error: "Leo couldn't complete that request. Please try again." }));
          const details = data?.details && typeof data.details === 'object' ? (data.details as Record<string, unknown>) : null;
          throw errorFromAiFailure({
            httpStatus: response.status,
            code: typeof data?.code === 'string' ? data.code : undefined,
            retryAfter,
            message: formatGeminiProviderError(String(data?.error || data?.message || "Leo couldn't complete that request. Please try again."), {
              httpStatus: typeof details?.httpStatus === 'number' ? details.httpStatus : response.status,
              message: typeof details?.message === 'string' ? details.message : undefined,
            }),
          });
        };

        const contentType = response.headers.get('content-type') || '';
        if (!contentType.includes('text/event-stream')) {
          if (!response.ok) {
            await failFromJson();
          }
          const data = await response.json().catch(() => ({ error: 'Unable to generate a response.' }));
          if (data?.success === false || data?.error) {
            throw errorFromAiFailure({
              httpStatus: response.status,
              code: typeof data?.code === 'string' ? data.code : undefined,
              retryAfter,
              message: String(data?.error || data?.message || "Leo couldn't complete that request. Please try again."),
            });
          }
          return asSuccess(data as Record<string, unknown>);
        }

        if (!response.ok) {
          await failFromJson();
        }

        return await readSse(response, {
          onDelta: (text) => {
            receivedDelta = true;
            input.onDelta?.(text);
          },
          onStatus: input.onStatus,
          signal: timeout.signal,
        });
      }, {
        signal: timeout.signal,
        hasPartial: () => receivedDelta,
        isRetryable: isRetryableAiError,
        retryAfter: (error) => (error instanceof RetryableAiError ? error.retryAfter : undefined),
        onEvent: (event, details) =>
          logAppEvent('ai', event, {
            ...details,
            requestId,
            stream: true,
            interrupted: receivedDelta,
            maxRetries: MAX_AI_PROVIDER_RETRIES,
          }),
      });
    } finally {
      timeout.cleanup();
    }
  },

  dailyLimit: dailyAiLimit,
  parseSchedule,
};

export type { GenerateFailure };
