const {
  createRunOncePlugin,
  withGradleProperties,
} = require("expo/config-plugins");

/**
 * Cap Gradle parallelism so the native build fits in small workers.
 *
 * The video-composer native graph (Dawn/WebGPU JSI bridge, patched Skia,
 * skia-webgpu-video, Reanimated) OOM-kills EAS's default medium worker
 * (4 vCPU / ~16 GB) when several heavy tasks overlap: CMake link steps,
 * Kotlin compiles, and dexing all run at once (`org.gradle.parallel=true`
 * with 4 workers on 4 cores).
 *
 * `org.gradle.workers.max=2` serializes enough of that overlap to lower
 * peak RSS while keeping some parallelism. If a build still dies with
 * "Gradle build daemon disappeared unexpectedly", lower to 1 (slower but
 * safer) — or move to `resourceClass: large` once the Expo plan allows it.
 */
const withBuildMemory = (config) => {
  config = withGradleProperties(config, (gradleConfig) => {
    const props = gradleConfig.modResults.filter(
      (entry) => entry.key !== "org.gradle.workers.max",
    );
    props.push({
      type: "property",
      key: "org.gradle.workers.max",
      value: "2",
    });
    gradleConfig.modResults = props;
    return gradleConfig;
  });
  return config;
};

module.exports = createRunOncePlugin(withBuildMemory, "with-build-memory");
