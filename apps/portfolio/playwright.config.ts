import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  fullyParallel: true,
  workers: 2,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "on-first-retry",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] }, testIgnore: /webkit\.spec\.ts/ },
    { name: "mobile-chromium", use: { ...devices["Pixel 5"] }, testIgnore: /webkit\.spec\.ts/ },
    { name: "webkit", use: { ...devices["iPhone 13"] }, testMatch: /webkit\.spec\.ts/ },
  ],
  webServer: {
    command: "pnpm exec vite preview --host 127.0.0.1 --port 3100 --strictPort",
    url: "http://127.0.0.1:3100",
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
