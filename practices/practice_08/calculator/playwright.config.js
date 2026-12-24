import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests-client",
  timeout: 20000,
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: {
    browserName: "chromium",
    headless: true,
    viewport: { width: 1280, height: 800 },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
