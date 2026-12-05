export const AD_CONSENT_TIMEOUT_MS = 8_000;

/**
 * UMP must complete before any ads are requested, including Google demo units.
 * A timeout or SDK error is not consent.
 */
export function resolvedCanRequestAds(input: {
  consentEstablished: boolean;
  sdkCanRequestAds?: boolean;
}) {
  if (!input.consentEstablished) return false;
  return input.sdkCanRequestAds !== false;
}

export function shouldRequestAdsAfterConsent(input: { canRequestAds: boolean; usingTestAds?: boolean }) {
  return input.canRequestAds === true;
}

export function parseTestDeviceIds(
  value: string | null | undefined,
  options?: { includeEmulator?: boolean },
) {
  const extra = String(value ?? '')
    .split(/[,\s]+/)
    .map((item) => item.trim())
    .filter(Boolean)
    .filter((item, index, list) => list.indexOf(item) === index);
  if (options?.includeEmulator === false) return extra.filter((item) => item !== 'EMULATOR');
  return ['EMULATOR', ...extra.filter((item) => item !== 'EMULATOR')];
}

/** UMP debug geography for TEST_ADS only. Production must not set a mock region. */
export const TEST_ADS_UMP_DEBUG_GEOGRAPHY = 'OTHER' as const;
