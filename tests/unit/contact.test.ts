import type { APIContext } from 'astro';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/pages/api/contact';

const VALID = { name: 'Ada', email: 'ada@example.com', message: 'Hello' };

async function post(body: BodyInit): Promise<Response> {
    const request = new Request('https://example.com/api/contact', {
        method: 'POST',
        body,
    });
    return await POST({ request } as APIContext);
}

function form(fields: Record<string, string>): FormData {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.set(key, value);
    return data;
}

describe('POST /api/contact', () => {
    beforeEach(() => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
    });
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('accepts and trims a valid submission', async () => {
        const res = await post(form({ ...VALID, email: ' ada@example.com ' }));
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ ok: true });
        expect(console.warn).toHaveBeenCalledWith(expect.any(String), VALID);
    });

    it.each([
        ['blank name', { name: '  ' }, 'Name required.'],
        ['malformed email', { email: 'nope' }, 'Email invalid.'],
        ['blank message', { message: '' }, 'Message required.'],
    ])('rejects %s', async (_case, override, error) => {
        const res = await post(form({ ...VALID, ...override }));
        expect(res.status).toBe(400);
        expect(await res.json()).toEqual({ error });
    });

    it('rejects a file sent in place of a text field', async () => {
        const data = form(VALID);
        data.set('name', new File(['x'], 'x.txt'));
        expect((await post(data)).status).toBe(400);
    });

    it('rejects a body that is not form data', async () => {
        const res = await post('{"name":"Ada"}');
        expect(res.status).toBe(400);
        expect(await res.json()).toEqual({ error: 'Invalid form data.' });
    });

    it('drops honeypot submissions without processing them', async () => {
        const res = await post(form({ ...VALID, website: 'spam' }));
        expect(res.status).toBe(200);
        expect(console.warn).not.toHaveBeenCalled();
    });
});
