import { defineConfig } from '@playwright/test';

// End-to-end tests run against the production build so they exercise exactly what ships.
// `npm run test:e2e` builds first, then serves ./dist.
//
// Set E2E_BASE_URL to test a deployed site instead (a Vercel preview, say):
//   E2E_BASE_URL=https://cutmark-git-my-branch.vercel.app npm run test:e2e
// If preview deployments are protected, also set VERCEL_AUTOMATION_BYPASS_SECRET.
const remote = process.env.E2E_BASE_URL;
const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;

export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: remote ?? 'http://localhost:4173',
    acceptDownloads: true,
    trace: 'retain-on-failure',
    extraHTTPHeaders: bypass ? { 'x-vercel-protection-bypass': bypass, 'x-vercel-set-bypass-cookie': 'true' } : undefined,
  },
  webServer: remote
    ? undefined
    : {
        command: 'npm run build && npx vite preview --port 4173 --strictPort',
        url: 'http://localhost:4173',
        reuseExistingServer: true,
        timeout: 180_000,
      },
});
