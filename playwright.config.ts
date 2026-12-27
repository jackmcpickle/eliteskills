import { defineConfig, devices } from '@playwright/test';

// `worker` serves the production build; run `pnpm build` first.
const IS_WORKER = process.env.E2E_TARGET === 'worker';
const PORT = IS_WORKER ? 4322 : 4321;
const SERVE_COMMAND = IS_WORKER
    ? `pnpm preview --host 127.0.0.1 --port ${PORT}`
    : `pnpm dev --host 127.0.0.1 --port ${PORT}`;
const BASE_URL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
    testDir: './tests/e2e',
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 2 : 0,
    workers: process.env.CI ? 2 : undefined,
    reporter: process.env.CI
        ? [['html', { open: 'never' }], ['github']]
        : 'html',
    use: {
        baseURL: BASE_URL,
        trace: 'on-first-retry',
        screenshot: 'only-on-failure',
    },
    projects: [
        {
            name: 'chromium',
            use: { ...devices['Desktop Chrome'] },
        },
    ],
    webServer: {
        command: SERVE_COMMAND,
        // Astro backgrounds its servers when run by an AI agent; keep them attached.
        env: { ASTRO_DEV_BACKGROUND: '0', ASTRO_PREVIEW_BACKGROUND: '0' },
        url: BASE_URL,
        reuseExistingServer: !process.env.CI,
        timeout: process.env.CI ? 120_000 : 30_000,
    },
});
