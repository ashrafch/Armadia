const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// expo-sqlite runs as WebAssembly on web and needs a cross-origin isolated page.
config.resolver.assetExts.push('wasm');
config.server.enhanceMiddleware = (middleware) => (req, res, next) => {
  res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  return middleware(req, res, next);
};

// The AI server is a separate package with its own dependencies.
config.resolver.blockList = [config.resolver.blockList, /[\\/]server[\\/].*/].flat().filter(Boolean);

module.exports = config;
