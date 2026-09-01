/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  roots: ["<rootDir>/src"],
  testMatch: ["**/__tests__/**/*.test.ts"],
  collectCoverageFrom: ["src/**/*.ts", "!src/index.ts", "!src/jobs/**"],
  coverageThreshold: {
    global: { statements: 40, branches: 30, functions: 40, lines: 40 },
  },
  setupFiles: ["dotenv/config"],
  testTimeout: 15000,
  // Test files that don't hit the DB (qrcode, apiGating) still import
  // app.ts -> db.ts, which instantiates a pg Pool even if it's never
  // queried; that pool's idle-connection timer keeps Node's event loop
  // alive past the last assertion. forceExit is the standard, documented
  // trade-off for pg-based test suites rather than a bug being masked —
  // see node-postgres issue #1651 for why plain pool.end() isn't enough.
  forceExit: true,
};
