import { PlayVerifyError } from './play-verify.ts';

export const GOOGLE_OIDC_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'] as const;
export const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';

export type GoogleOidcClaims = {
  iss?: string;
  aud?: string | string[];
  exp?: number;
  iat?: number;
  email?: string;
  email_verified?: boolean | string;
  sub?: string;
};

export type GoogleJwk = JsonWebKey & { kid?: string; alg?: string; use?: string };

export type RtdnAuthInput = {
  authorization: string | null | undefined;
  serviceAccountEmail: string | undefined;
  audience: string | undefined;
  nowMs?: number;
  jwks?: { keys: GoogleJwk[] };
  fetchJwks?: () => Promise<{ keys: GoogleJwk[] }>;
};

let cachedJwks: { keys: GoogleJwk[]; expiresAt: number } | null = null;

export function bearerToken(authorization: string | null | undefined) {
  const value = String(authorization || '').trim();
  const match = /^Bearer\s+(\S+)/i.exec(value);
  return match?.[1] ?? '';
}

function padBase64(value: string) {
  const remainder = value.length % 4;
  return remainder ? `${value}${'='.repeat(4 - remainder)}` : value;
}

export function decodeBase64Url(value: string) {
  const normalized = padBase64(value.replace(/-/g, '+').replace(/_/g, '/'));
  const binary = atob(normalized);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function decodeJwtJson<T>(part: string): T {
  return JSON.parse(new TextDecoder().decode(decodeBase64Url(part))) as T;
}

function audienceValues(aud: GoogleOidcClaims['aud']) {
  if (Array.isArray(aud)) return aud.map((item) => String(item));
  if (typeof aud === 'string' && aud) return [aud];
  return [];
}

function emailVerified(value: GoogleOidcClaims['email_verified']) {
  return value === true || value === 'true';
}

async function defaultFetchJwks(): Promise<{ keys: GoogleJwk[] }> {
  const now = Date.now();
  if (cachedJwks && cachedJwks.expiresAt > now && cachedJwks.keys.length) return cachedJwks;
  const response = await fetch(GOOGLE_JWKS_URL);
  if (!response.ok) {
    throw new PlayVerifyError('Unable to load Google signing keys.', 503, 'jwks_unavailable');
  }
  const body = (await response.json()) as { keys?: GoogleJwk[] };
  const keys = Array.isArray(body.keys) ? body.keys : [];
  if (!keys.length) {
    throw new PlayVerifyError('Google signing keys are empty.', 503, 'jwks_unavailable');
  }
  const maxAge = Number(/max-age=(\d+)/i.exec(response.headers.get('cache-control') || '')?.[1] || 3600);
  cachedJwks = { keys, expiresAt: now + Math.max(60, maxAge) * 1000 };
  return cachedJwks;
}

async function importRsaJwk(jwk: GoogleJwk) {
  return crypto.subtle.importKey(
    'jwk',
    {
      kty: 'RSA',
      n: jwk.n,
      e: jwk.e,
      alg: 'RS256',
      ext: true,
    },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify'],
  );
}

async function verifyRs256(signingInput: string, signature: Uint8Array, jwk: GoogleJwk) {
  const key = await importRsaJwk(jwk);
  const signatureBuffer = new ArrayBuffer(signature.byteLength);
  new Uint8Array(signatureBuffer).set(signature);
  return crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    key,
    signatureBuffer,
    new TextEncoder().encode(signingInput),
  );
}

export async function verifyGoogleOidcJwt(input: RtdnAuthInput): Promise<GoogleOidcClaims> {
  const serviceAccountEmail = input.serviceAccountEmail?.trim().toLowerCase() ?? '';
  const audience = input.audience?.trim() ?? '';
  if (!serviceAccountEmail || !audience) {
    throw new PlayVerifyError(
      'Play RTDN OIDC is not configured. Set GOOGLE_PLAY_RTDN_SERVICE_ACCOUNT and GOOGLE_PLAY_RTDN_AUDIENCE.',
      401,
      'missing_auth_config',
    );
  }

  const token = bearerToken(input.authorization);
  if (!token) {
    throw new PlayVerifyError('Missing Google OIDC bearer token.', 401, 'missing_token');
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new PlayVerifyError('Invalid Google OIDC token.', 401, 'invalid_token');
  }

  let header: { alg?: string; kid?: string; typ?: string };
  let payload: GoogleOidcClaims;
  try {
    header = decodeJwtJson(parts[0]);
    payload = decodeJwtJson(parts[1]);
  } catch {
    throw new PlayVerifyError('Invalid Google OIDC token.', 401, 'invalid_token');
  }

  if (header.alg !== 'RS256') {
    throw new PlayVerifyError('Invalid Google OIDC token algorithm.', 401, 'invalid_token');
  }
  if (!header.kid) {
    throw new PlayVerifyError('Invalid Google OIDC token.', 401, 'invalid_token');
  }

  let jwks = input.jwks ?? (input.fetchJwks ? await input.fetchJwks() : await defaultFetchJwks());
  let jwk = jwks.keys.find((item) => item.kid === header.kid);
  if (!jwk && !input.jwks && !input.fetchJwks) {
    cachedJwks = null;
    jwks = await defaultFetchJwks();
    jwk = jwks.keys.find((item) => item.kid === header.kid);
  }
  if (!jwk?.n || !jwk.e) {
    throw new PlayVerifyError('Invalid Google OIDC token signature.', 401, 'invalid_signature');
  }

  const signature = decodeBase64Url(parts[2]);
  const ok = await verifyRs256(`${parts[0]}.${parts[1]}`, signature, jwk);
  if (!ok) {
    throw new PlayVerifyError('Invalid Google OIDC token signature.', 401, 'invalid_signature');
  }

  const nowSec = Math.floor((input.nowMs ?? Date.now()) / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 60) {
    throw new PlayVerifyError('Google OIDC token expired.', 401, 'expired_token');
  }
  if (!payload.iss || !GOOGLE_OIDC_ISSUERS.includes(payload.iss as (typeof GOOGLE_OIDC_ISSUERS)[number])) {
    throw new PlayVerifyError('Google OIDC token issuer is invalid.', 401, 'wrong_issuer');
  }
  if (!audienceValues(payload.aud).includes(audience)) {
    throw new PlayVerifyError('Google OIDC token audience is invalid.', 401, 'wrong_audience');
  }
  const email = String(payload.email || '').trim().toLowerCase();
  if (!email || email !== serviceAccountEmail) {
    throw new PlayVerifyError('Google OIDC token service account is invalid.', 401, 'wrong_service_account');
  }
  if (!emailVerified(payload.email_verified)) {
    throw new PlayVerifyError('Google OIDC token service account is invalid.', 401, 'wrong_service_account');
  }
  return payload;
}
