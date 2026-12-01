export const GOOGLE_TEST_PUBLISHER_ID: '3940256099942544';

export const GOOGLE_TEST_AD_IDS: {
  readonly androidAppId: string;
  readonly iosAppId: string;
  readonly androidBanner: string;
  readonly androidInterstitial: string;
  readonly iosBanner: string;
  readonly iosInterstitial: string;
};

export function isGoogleTestAdId(value: string | null | undefined): boolean;
