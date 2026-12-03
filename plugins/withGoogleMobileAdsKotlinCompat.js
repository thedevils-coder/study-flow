const fs = require('fs');
const path = require('path');
const { withDangerousMod, withProjectBuildGradle } = require('expo/config-plugins');

/**
 * Expo SDK 54 / RN 0.81.5 compile Android with Kotlin 2.1.20.
 * react-native-google-mobile-ads 16.5.0 depends on play-services-ads:25.4.0,
 * which ships Kotlin 2.3.0 metadata. That fails:
 *   :react-native-google-mobile-ads:compileReleaseKotlin
 *
 * Invertase's official scoped workaround (PR #866 / current GMA docs):
 * add -Xskip-metadata-version-check only on this module when Kotlin < 2.3.
 * The module consumes the Ads public Java API, so this is a compiler
 * compatibility setting, not a Kotlin or Ads SDK version change.
 */
const MARKER = 'studyflow-gma-kotlin-metadata';

const LIBRARY_SNIPPET = `
// ${MARKER}
def kotlinVersionForCompile = {
  if (project.rootProject.ext.has('kotlinVersion')) {
    return project.rootProject.ext.kotlinVersion.toString()
  }
  if (project.hasProperty('KOTLIN_VERSION')) {
    return project.property('KOTLIN_VERSION').toString()
  }
  return getExtOrDefault('kotlinVersion', '1.8.22').toString()
}()

def kotlinNeedsAdsMetadataSkip = {
  def parts = kotlinVersionForCompile.tokenize('.')*.toInteger()
  def major = parts.size() > 0 ? parts[0] : 0
  def minor = parts.size() > 1 ? parts[1] : 0
  return major < 2 || (major == 2 && minor < 3)
}()

if (kotlinNeedsAdsMetadataSkip) {
  tasks.withType(org.jetbrains.kotlin.gradle.tasks.KotlinCompile).configureEach {
    kotlinOptions.freeCompilerArgs += ["-Xskip-metadata-version-check"]
  }
}
`;

const ROOT_SNIPPET = `
// ${MARKER}: play-services-ads 25.4.0 Kotlin 2.3 metadata vs Kotlin 2.1.20
gradle.projectsEvaluated {
  rootProject.subprojects.each { subproject ->
    if (subproject.name.contains('react-native-google-mobile-ads')) {
      subproject.tasks.withType(org.jetbrains.kotlin.gradle.tasks.KotlinCompile).configureEach {
        kotlinOptions.freeCompilerArgs += ["-Xskip-metadata-version-check"]
      }
    }
  }
}
`;

function applyLibraryGradlePatch(contents) {
  if (contents.includes(MARKER)) return contents;
  const anchor = "apply plugin: 'kotlin-android'";
  if (!contents.includes(anchor)) return contents;
  return contents.replace(anchor, `${anchor}\n${LIBRARY_SNIPPET}`);
}

function applyRootGradlePatch(contents) {
  if (contents.includes(MARKER)) return contents;
  return `${contents.trimEnd()}\n${ROOT_SNIPPET}\n`;
}

function withPatchedMobileAdsGradle(config) {
  return withDangerousMod(config, [
    'android',
    async (mod) => {
      const gradlePath = path.join(
        mod.modRequest.projectRoot,
        'node_modules/react-native-google-mobile-ads/android/build.gradle',
      );
      if (!fs.existsSync(gradlePath)) return mod;
      const next = applyLibraryGradlePatch(fs.readFileSync(gradlePath, 'utf8'));
      fs.writeFileSync(gradlePath, next);
      return mod;
    },
  ]);
}

function withRootKotlinSkip(config) {
  return withProjectBuildGradle(config, (mod) => {
    if (mod.modResults.language && mod.modResults.language !== 'groovy') return mod;
    mod.modResults.contents = applyRootGradlePatch(mod.modResults.contents);
    return mod;
  });
}

function withGoogleMobileAdsKotlinCompat(config) {
  config = withPatchedMobileAdsGradle(config);
  config = withRootKotlinSkip(config);
  return config;
}

module.exports = withGoogleMobileAdsKotlinCompat;
module.exports.applyLibraryGradlePatch = applyLibraryGradlePatch;
module.exports.applyRootGradlePatch = applyRootGradlePatch;
module.exports.MARKER = MARKER;
