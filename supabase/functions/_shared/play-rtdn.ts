import { PLAY_PACKAGE_NAME } from './play-subscription.ts';
import { type RtdnAuthInput, verifyGoogleOidcJwt } from './google-oidc.ts';
import type { DeveloperNotification, PubSubPush } from './play-types.ts';
import { PlayVerifyError, requirePurchaseToken } from './play-verify.ts';

export type { RtdnAuthInput } from './google-oidc.ts';
export { verifyGoogleOidcJwt } from './google-oidc.ts';

export async function assertRtdnGoogleOidc(input: RtdnAuthInput) {
  return verifyGoogleOidcJwt(input);
}

function padBase64(value: string) {
  const remainder = value.length % 4;
  return remainder ? `${value}${'='.repeat(4 - remainder)}` : value;
}

export function decodePubSubMessage(payload: PubSubPush): DeveloperNotification | null {
  const encoded = payload.message?.data?.trim();
  if (!encoded) return null;
  try {
    const json = atob(padBase64(encoded.replace(/-/g, '+').replace(/_/g, '/')));
    return JSON.parse(json) as DeveloperNotification;
  } catch {
    throw new PlayVerifyError('Invalid Real-time developer notification.', 400, 'invalid_notification');
  }
}

export function purchaseTokenFromNotification(notification: DeveloperNotification) {
  const token =
    notification.subscriptionNotification?.purchaseToken?.trim() ||
    notification.voidedPurchaseNotification?.purchaseToken?.trim() ||
    '';
  if (!token) return null;
  return requirePurchaseToken(token);
}

export function assertNotificationPackage(notification: DeveloperNotification, expected = PLAY_PACKAGE_NAME) {
  if (notification.packageName && notification.packageName !== expected) {
    throw new PlayVerifyError('Unexpected Google Play package in notification.', 400, 'invalid_package');
  }
}
