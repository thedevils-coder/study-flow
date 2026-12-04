export const AD_CONSENT_TIMEOUT_MS = 8_000;

/**
 * UMP must complete before production ads are requested.
 * A timeout or SDK error is not consent — canRequestAds stays false.
 * Google sample units in preview/dev may still request ads via
 * shouldRequestAdsAfterConsent({ usingTestAds: true }).
 */
export function resolvedCanRequestAds(input: {
  consentEstablished: boolean;
  sdkCanRequestAds?: boolean;
}) {
  if (!input.consentEstablished) return false;
  return input.sdkCanRequestAds !== false;
}

export function shouldRequestAdsAfterConsent(input: { canRequestAds: boolean; usingTestAds: boolean }) {
  if (input.usingTestAds) return true;
  return input.canRequestAds;
}

export function parseTestDeviceIds(value: string | null | undefined) {
  const extra = String(value ?? '')
    .split(/[,\s]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  return ['EMULATOR', ...extra.filter((item) => item !== 'EMULATOR')];
}
