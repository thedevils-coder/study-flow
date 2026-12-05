import { createSign, generateKeyPairSync } from 'node:crypto';

import type { RtdnAuthInput } from '@/lib/play-billing/google-oidc';

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const publicJwk = publicKey.export({ format: 'jwk' });

export const RTDN_KID = 'test-rtdn-kid';
export const RTDN_SERVICE_ACCOUNT = 'studyflow-rtdn@example.iam.gserviceaccount.com';
export const RTDN_AUDIENCE = 'https://bcrvslngdgtxhnvzntjy.supabase.co/functions/v1/play-billing-rtdn';

export function testJwks() {
  return {
    keys: [
      {
        ...publicJwk,
        kid: RTDN_KID,
        alg: 'RS256',
        use: 'sig',
        kty: 'RSA',
      },
    ],
  };
}

function encode(value: object) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

export function signRtdnJwt(
  claims: Record<string, unknown> = {},
  header: Record<string, unknown> = {},
) {
  const now = Math.floor(Date.now() / 1000);
  const h = encode({ alg: 'RS256', typ: 'JWT', kid: RTDN_KID, ...header });
  const p = encode({
    iss: 'https://accounts.google.com',
    aud: RTDN_AUDIENCE,
    email: RTDN_SERVICE_ACCOUNT,
    email_verified: true,
    iat: now,
    exp: now + 3600,
    ...claims,
  });
  const signer = createSign('RSA-SHA256');
  signer.update(`${h}.${p}`);
  signer.end();
  return `${h}.${p}.${signer.sign(privateKey).toString('base64url')}`;
}

export function rtdnAuth(overrides: Partial<RtdnAuthInput> = {}): RtdnAuthInput {
  return {
    authorization: `Bearer ${signRtdnJwt()}`,
    serviceAccountEmail: RTDN_SERVICE_ACCOUNT,
    audience: RTDN_AUDIENCE,
    jwks: testJwks(),
    ...overrides,
  };
}
