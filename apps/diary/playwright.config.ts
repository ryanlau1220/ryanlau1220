import { defineConfig, devices } from "@playwright/test";
// The test server runs the built Worker with isolated D1 and R2 fixtures.
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  // The 3D scene renders in software on machines without a GPU, which slows every interaction.
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 2,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    baseURL: "http://127.0.0.1:3101",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      testIgnore: /(?:csrf-last|webkit)\.spec\.ts/,
    },
    {
      name: "mobile-chromium",
      use: { ...devices["Pixel 5"] },
      testIgnore: /(?:csrf-last|webkit)\.spec\.ts/,
    },
    { name: "webkit", use: { ...devices["iPhone 13"] }, testMatch: /webkit\.spec\.ts/ },
    {
      // Runs only after both projects above have finished (see tests/csrf-last.spec.ts for why).
      name: "csrf-last",
      use: { ...devices["Desktop Chrome"] },
      testMatch: /csrf-last\.spec\.ts/,
      dependencies: ["chromium", "mobile-chromium"],
    },
  ],
  webServer: {
    // The test server seeds its own storage before opening the browser port.
    command: "node tests/serve.mjs",
    url: "http://127.0.0.1:3101",
    // Never reuse a running server: the owner tests need this exact test.env configuration.
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
