// Build variants on top of app.json.
// Default: Kanova Estimator.
// APP_VARIANT=classic: the same app named "Clean Quotes", with no Kanova web links.
// Same package ID, so it replaces Kanova Estimator on a phone. It gets its own update
// channel ("classic") so Kanova updates never reach it. See eas.json "preview-classic".
module.exports = ({ config }) => {
  if (process.env.APP_VARIANT !== 'classic') return config;
  return {
    ...config,
    name: 'Clean Quotes',
    extra: { ...config.extra, variant: 'classic' },
  };
};
