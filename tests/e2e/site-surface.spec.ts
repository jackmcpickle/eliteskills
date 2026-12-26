import { readdirSync } from 'node:fs';
import { test, expect } from '@playwright/test';

const SKILL_SLUGS = readdirSync('src/content/skills')
    .filter((file) => file.endsWith('.md'))
    .map((file) => file.replace(/\.md$/, ''));

// Framework, adapter and CSS upgrades break these before anything else.
test.describe('Site surface', () => {
    for (const slug of SKILL_SLUGS) {
        test(`/skills/${slug} renders without script errors`, async ({
            page,
        }) => {
            const errors: string[] = [];
            page.on('pageerror', (error) => errors.push(error.message));

            const res = await page.goto(`/skills/${slug}`);
            expect(res?.status()).toBe(200);
            await expect(page.locator('h1').first()).toBeVisible();
            expect(errors).toEqual([]);
        });
    }

    test('skills index links to every skill', async ({ page }) => {
        await page.goto('/skills');
        for (const slug of SKILL_SLUGS) {
            await expect(
                page.locator(`a[href^="/skills/${slug}"]`).first(),
            ).toBeAttached();
        }
    });

    test('tailwind styles are applied', async ({ page }) => {
        await page.goto('/contact');
        const usesTailwind = await page.evaluate(() =>
            [...document.styleSheets]
                .filter(
                    (sheet) =>
                        sheet.href === null ||
                        sheet.href.startsWith(location.origin),
                )
                .some((sheet) =>
                    [...sheet.cssRules].some((rule) =>
                        rule.cssText.includes('--tw-'),
                    ),
                ),
        );
        expect(usesTailwind).toBe(true);
    });

    test('unknown paths return 404', async ({ request }) => {
        expect((await request.get('/does-not-exist')).status()).toBe(404);
    });

    test('llms.txt lists the skills as plain text', async ({ request }) => {
        const res = await request.get('/llms.txt');
        expect(res.status()).toBe(200);
        expect(res.headers()['content-type']).toContain('text/plain');
        expect(await res.text()).toContain('## Available Skills');
    });

    test('well-known index lists installable skills', async ({ request }) => {
        const res = await request.get('/.well-known/agent-skills/index.json');
        expect(res.status()).toBe(200);
        const index = (await res.json()) as { skills: unknown[] };
        expect(index.skills.length).toBeGreaterThanOrEqual(10);
    });

    test('contact API validates on the server', async ({
        request,
        baseURL,
    }) => {
        const headers = { Origin: baseURL ?? '' };
        const valid = { name: 'E2E', email: 'e2e@example.com', message: 'Hi' };

        const ok = await request.post('/api/contact', {
            headers,
            form: valid,
        });
        expect(ok.status()).toBe(200);
        expect(await ok.json()).toEqual({ ok: true });

        const bad = await request.post('/api/contact', {
            headers,
            form: { ...valid, email: 'nope' },
        });
        expect(bad.status()).toBe(400);
    });
});
