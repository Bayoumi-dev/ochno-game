// Builds on app.json. APP_VARIANT (set per profile in eas.json) picks the build:
// development and staging builds install next to the store app, with their own id and name.
const VARIANTS = {
  development: { suffix: '.dev', name: 'Ochno Dev' },
  staging: { suffix: '.staging', name: 'Ochno Staging' },
  // Sideloaded test builds from the VPS (deploy/vps/build-apk.sh); installs beside the others.
  test: { suffix: '.test', name: 'Ochno Test' },
  production: { suffix: '', name: 'Ochno' },
};

module.exports = ({ config }) => {
  const variant = VARIANTS[process.env.APP_VARIANT] ? process.env.APP_VARIANT : 'development';
  const { suffix, name } = VARIANTS[variant];

  // Sentry uploads source maps during EAS builds when SENTRY_AUTH_TOKEN is set.
  const plugins = config.plugins.map((plugin) =>
    plugin === '@sentry/react-native'
      ? [
          '@sentry/react-native/expo',
          {
            organization: process.env.SENTRY_ORG,
            project: process.env.SENTRY_PROJECT,
          },
        ]
      : plugin,
  );

  return {
    ...config,
    name,
    plugins,
    android: {
      ...config.android,
      package: `${config.android.package}${suffix}`,
      // Local and VPS builds pass BUILD_NUMBER so each APK installs over the last one.
      // (EAS builds number themselves: appVersionSource is remote.)
      ...(process.env.BUILD_NUMBER ? { versionCode: Number(process.env.BUILD_NUMBER) } : {}),
    },
    extra: { ...config.extra, appVariant: variant },
  };
};
