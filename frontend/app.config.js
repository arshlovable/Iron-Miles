/**
 * Dynamic Expo config. app.json stays the source of truth.
 * EAS production builds use OneSignal production mode and production APNs;
 * preview/local stay on development. Android plugin options are unchanged.
 *
 * iOS push: onesignal-expo-plugin adds NSE, app group, and aps-environment from
 * plugin `mode`. We mirror aps-environment here for production EAS profile clarity.
 * Set ios.appleTeamId when known (Apple Developer Team ID) so the NSE target gets
 * DEVELOPMENT_TEAM at prebuild; EAS can also supply team via managed credentials.
 */
module.exports = ({ config }) => {
  const isProductionEas = process.env.EAS_BUILD_PROFILE === 'production';
  const oneSignalMode = isProductionEas ? 'production' : 'development';
  const apsEnvironment = isProductionEas ? 'production' : 'development';

  return {
    ...config,
    ios: {
      ...config.ios,
      infoPlist: {
        ...(config.ios?.infoPlist ?? {}),
        ITSAppUsesNonExemptEncryption: false,
      },
      entitlements: {
        ...(config.ios?.entitlements ?? {}),
        'aps-environment': apsEnvironment,
      },
    },
    plugins: (config.plugins ?? []).map((plugin) => {
      if (!Array.isArray(plugin) || plugin[0] !== 'onesignal-expo-plugin') {
        return plugin;
      }
      const options = plugin[1] && typeof plugin[1] === 'object' ? plugin[1] : {};
      return [plugin[0], { ...options, mode: oneSignalMode }];
    }),
  };
};
