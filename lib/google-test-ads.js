'use strict';

/** Official Google sample publisher. Never ship these IDs in a production extra/config. */
const GOOGLE_TEST_PUBLISHER_ID = '3940256099942544';

/**
 * Google demo units for TEST_ADS builds (development / preview / local).
 * Android banner is the adaptive demo unit; interstitial is the official demo interstitial.
 * https://developers.google.com/admob/android/test-ads
 */
const GOOGLE_TEST_AD_IDS = {
  androidAppId: 'ca-app-pub-3940256099942544~3347511713',
  iosAppId: 'ca-app-pub-3940256099942544~1458002511',
  androidBanner: 'ca-app-pub-3940256099942544/9214589741',
  androidInterstitial: 'ca-app-pub-3940256099942544/1033173712',
  iosBanner: 'ca-app-pub-3940256099942544/2934735716',
  iosInterstitial: 'ca-app-pub-3940256099942544/4411468910',
};

function isGoogleTestAdId(value) {
  return String(value || '').includes(GOOGLE_TEST_PUBLISHER_ID);
}

module.exports = {
  GOOGLE_TEST_PUBLISHER_ID,
  GOOGLE_TEST_AD_IDS,
  isGoogleTestAdId,
};
