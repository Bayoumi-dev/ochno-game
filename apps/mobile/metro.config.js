// Learn more: https://docs.expo.dev/guides/customizing-metro/
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// The Colyseus client imports Node's `ws` package as a fallback. React Native has a
// built-in WebSocket, so point `ws` at it instead of bundling Node's networking code.
const wsShim = path.resolve(__dirname, 'src/net/ws-shim.js');
const defaultResolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'ws' && platform !== 'web') {
    return { type: 'sourceFile', filePath: wsShim };
  }
  return defaultResolve
    ? defaultResolve(context, moduleName, platform)
    : context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
