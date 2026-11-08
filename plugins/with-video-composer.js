const { createRunOncePlugin, withInfoPlist } = require("expo/config-plugins");

/**
 * Video composer native tweaks.
 *
 * - iOS: allow ProMotion to render the Skia preview at its native frame rate.
 * - No background audio mode: export/upload stop when the app backgrounds.
 */
const withVideoComposer = (config) => {
  config = withInfoPlist(config, (plistConfig) => {
    plistConfig.modResults = {
      ...plistConfig.modResults,
      CADisableMinimumFrameDurationOnPhone: true,
    };
    return plistConfig;
  });

  return config;
};

module.exports = createRunOncePlugin(withVideoComposer, "with-video-composer");
