// Browser E2E: its own anvil (8546) + backend (8788) + vite (5175), so it never touches a running dev stack.
// Needs anvil / forge on PATH. Run: pnpm --filter @credpass/frontend e2e   (CAPTURE=1 also saves docs/figures/screens/*.png)
import { defineConfig, devices } from "@playwright/test";

export const ANVIL_RPC = "http://127.0.0.1:8546";
const BACKEND_PORT = 8788;
const WEB_PORT = 5175;
const DEPLOYMENTS = "deployments/e2e.json";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 5 * 60_000,
  expect: { timeout: 30_000 },
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    ...devices["Desktop Chrome"],
    viewport: { width: 1280, height: 900 },
  },
  // Started in order: the stack must deploy before copy-assets reads the deployments file.
  webServer: [
    {
      command: "pnpm --filter @credpass/scripts dev:stack",
      port: BACKEND_PORT,
      timeout: 180_000,
      reuseExistingServer: false,
      env: { ANVIL_PORT: "8546", BACKEND_PORT: String(BACKEND_PORT), DEPLOYMENTS_OUT: DEPLOYMENTS },
    },
    {
      command: `node scripts/copy-assets.mjs && vite --port ${WEB_PORT} --strictPort`,
      url: `http://localhost:${WEB_PORT}`,
      timeout: 60_000,
      reuseExistingServer: false,
      env: { DEPLOYMENTS_FILE: DEPLOYMENTS, BACKEND_URL: `http://127.0.0.1:${BACKEND_PORT}` },
    },
  ],
});
