// Metro (bundler) config for the monorepo.
// The shared packages are resolved straight from packages/ instead of through the npm workspace
// links in node_modules. On Windows those links can store the drive letter in a different case
// (d:\ vs D:\) from the folder the app is started in, and Metro then can't find the packages.
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

config.watchFolders = [monorepoRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(monorepoRoot, 'node_modules'),
];
config.resolver.extraNodeModules = {
  '@kanova/pricing': path.resolve(monorepoRoot, 'packages/pricing'),
  '@kanova/vision': path.resolve(monorepoRoot, 'packages/vision'),
};

const sharedPackages = config.resolver.extraNodeModules;

/** "@kanova/vision/schema" → packages/vision/src/schema.ts, using the package's "exports" (or "main"). */
function sharedPackageFile(moduleName) {
  const match = /^(@kanova\/[^/]+)(\/.*)?$/.exec(moduleName);
  const dir = match && sharedPackages[match[1]];
  if (!dir) return null;
  const pkg = require(path.join(dir, 'package.json'));
  const subpath = '.' + (match[2] ?? '');
  const entry = pkg.exports?.[subpath] ?? (subpath === '.' ? pkg.main : null);
  return entry ? path.join(dir, entry) : null;
}

const defaultResolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const file = sharedPackageFile(moduleName);
  if (file) return { type: 'sourceFile', filePath: file };
  return (defaultResolve ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
