'use strict';

// Test-harness shim for MongoDB Node.js driver 7 under Jest.
//
// Driver 7 resolves its default `os` adapter with a dynamic `import('os')`
// (mongodb/lib/runtime_adapters.js). Jest 29 runs CommonJS test modules inside
// a vm context, where dynamic import() throws "A dynamic import callback was
// invoked without --experimental-vm-modules". The driver swallows that error and
// sends an empty client metadata document, which MongoDB rejects with "Missing
// required sub-document 'driver'", so every connection made inside a test hangs
// until server selection times out.
//
// Production (plain Node.js, no vm) is unaffected. This shim only replaces the
// dynamic import with the equivalent synchronous require of the same core
// module, and keeps the driver's own precedence (a caller-supplied
// runtimeAdapters.os still wins). jest.mock registrations survive
// jest.resetModules()/isolateModules(), so fresh module registries get it too.
jest.mock('mongodb/lib/runtime_adapters', () => {
  const actual = jest.requireActual('mongodb/lib/runtime_adapters');
  if (typeof actual.resolveRuntimeAdapters !== 'function') {
    throw new Error('mongodb runtime_adapters shim is stale: resolveRuntimeAdapters() is missing');
  }
  return {
    ...actual,
    resolveRuntimeAdapters: async (options) => ({
      os: options?.runtimeAdapters?.os ?? jest.requireActual('os'),
    }),
  };
});
