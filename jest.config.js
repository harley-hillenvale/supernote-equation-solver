module.exports = {
  preset: 'react-native',
  // compute-engine is published as ES modules only.
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@cortex-js)/)',
  ],
};
