export const AD_CONSENT_TIMEOUT_MS = 8_000;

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
