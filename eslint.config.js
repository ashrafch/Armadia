const { defineConfig } = require('eslint/config');
const expo = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expo,
  // The server is plain Node: Expo's rules about bundled environment variables do not apply.
  { files: ['server/**'], rules: { 'expo/no-env-var-destructuring': 'off' } },
  { ignores: ['dist/*', 'node_modules/*', 'server/node_modules/*', 'android/*', 'ios/*'] },
]);
