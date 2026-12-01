const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

/**
 * Play Console API 36 / Android 16: keep the activity resizable and allow
 * user rotation (phones, tablets, foldables). Expo's portrait lock maps to
 * android:screenOrientation="portrait", which fails large-screen policy.
 */
function withAndroidPlayCompatibility(config) {
  return withAndroidManifest(config, (mod) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(mod.modResults);
    const attrs = activity.$ ?? {};
    attrs['android:resizeableActivity'] = 'true';
    attrs['android:screenOrientation'] = 'fullUser';
    attrs['android:windowSoftInputMode'] = 'adjustResize';
    const existing = String(attrs['android:configChanges'] || '')
      .split('|')
      .map((item) => item.trim())
      .filter(Boolean);
    for (const token of [
      'keyboard',
      'keyboardHidden',
      'orientation',
      'screenSize',
      'screenLayout',
      'smallestScreenSize',
      'uiMode',
    ]) {
      if (!existing.includes(token)) existing.push(token);
    }
    attrs['android:configChanges'] = existing.join('|');
    activity.$ = attrs;
    return mod;
  });
}

module.exports = withAndroidPlayCompatibility;
