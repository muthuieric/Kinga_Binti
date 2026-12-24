const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// Types, API client and domain constants shared with the web app (imported as @shared/*).
config.watchFolders = [
  ...(config.watchFolders ?? []),
  path.resolve(__dirname, '../frontend/src/shared'),
];
// Shared files sit outside this folder, so point their package lookups back here.
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')];

module.exports = config;
