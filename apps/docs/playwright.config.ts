import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  workers: 2,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: "http://127.0.0.1:3103", trace: "on-first-retry" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] }, testIgnore: /webkit\.spec\.ts/ },
    {
      name: "mobile-chromium",
      use: { ...devices["Pixel 5"], colorScheme: "dark" },
      testIgnore: /webkit\.spec\.ts/,
    },
    { name: "webkit", use: { ...devices["iPhone 13"] }, testMatch: /webkit\.spec\.ts/ },
  ],
  webServer: {
    command: "python3 -m http.server 3103 --bind 127.0.0.1 --directory dist",
    url: "http://127.0.0.1:3103/",
    reuseExistingServer: !process.env.CI,
    timeout: 30000,
  },
});
