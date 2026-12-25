module.exports = {
  testEnvironment: 'node',
  // The HTML packages behind src/utils/htmlQuery.js (parse5, css-select and
  // domutils, with what they load) are ESM-only in their patched versions.
  // Node 24 loads them with require() in production; Jest 29's module runtime
  // cannot, so tests transpile just those packages to CommonJS.
  transform: {
    '[\\/]node_modules[\\/](boolbase|css-select|css-what|dom-serializer|domelementtype|domhandler|domutils|entities|nth-check|parse5|parse5-htmlparser2-tree-adapter)[\\/].+\\.js$': ['babel-jest', { babelrc: false, configFile: false, plugins: ['@babel/plugin-transform-export-namespace-from', '@babel/plugin-transform-modules-commonjs'] }],
    '\\.[jt]sx?$': 'babel-jest',
  },
  transformIgnorePatterns: ['^(?!.*[\\/]node_modules[\\/](boolbase|css-select|css-what|dom-serializer|domelementtype|domhandler|domutils|entities|nth-check|parse5|parse5-htmlparser2-tree-adapter)[\\/]).*[\\/]node_modules[\\/]'],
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
