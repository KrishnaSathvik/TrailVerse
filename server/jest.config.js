module.exports = {
  testEnvironment: 'node',
  // css-what 8.1 (patched for GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942 and
  // GHSA-9j36-46c5-8qff) is ESM-only. Node 24 loads it with require() in
  // production; Jest 29's module runtime cannot, so tests transpile just that
  // package to CommonJS.
  transform: {
    '[\\/]node_modules[\\/]css-what[\\/].+\\.js$': ['babel-jest', { babelrc: false, configFile: false, plugins: ['@babel/plugin-transform-modules-commonjs'] }],
    '\\.[jt]sx?$': 'babel-jest',
  },
  transformIgnorePatterns: ['[\\/]node_modules[\\/](?!css-what[\\/])'],
  globalSetup: '<rootDir>/tests/globalSetup.js',
  globalTeardown: '<rootDir>/tests/globalTeardown.js',
  setupFiles: ['<rootDir>/tests/providerDisabledBootstrap.js', '<rootDir>/tests/capturedFixturesBootstrap.js', '<rootDir>/tests/mongodbRuntimeAdaptersBootstrap.js'],
  moduleNameMapper: { '^.*artifacts/(trailie-zion-exposure-live-2026-09-25/.*\\.json)$': '<rootDir>/tests/fixtures/captured/$1' },
  setupFilesAfterEnv: ['<rootDir>/tests/setup.js'],
  testMatch: [
    '<rootDir>/tests/**/*.test.js',
    '<rootDir>/src/**/*.test.js'
  ],
  testPathIgnorePatterns: [
    '\\.live\\.(test|spec)\\.js$',
    '[/\\\\]live[/\\\\]',
  ],
  collectCoverageFrom: [
    'src/**/*.js',
    '!src/app.js',
    '!src/config/**',
    '!**/node_modules/**',
    '!**/coverage/**'
  ],
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'lcov', 'html'],
  testTimeout: 30000,
  verbose: true
};
