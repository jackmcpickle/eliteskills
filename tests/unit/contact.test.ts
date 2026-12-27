import type { APIContext } from 'astro';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/pages/api/contact';

const { send, limit } = vi.hoisted(() => ({ send: vi.fn(), limit: vi.fn() }));
vi.mock('cloudflare:workers', () => ({
    env: { CONTACT_EMAIL: { send }, CONTACT_LIMIT: { limit } },
}));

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
        limit.mockReset().mockResolvedValue({ success: true });
        send.mockReset().mockResolvedValue({ messageId: 'id' });
        for (const level of ['log', 'warn', 'error'] as const) {
            vi.spyOn(console, level).mockImplementation(() => {});
        }
    });
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('emails a trimmed submission, to be answered by reply', async () => {
        const res = await post(form({ ...VALID, email: ' ada@example.com ' }));
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ ok: true });
        expect(send).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({
                to: 'jack@mcpickle.com.au',
                replyTo: 'ada@example.com',
                subject: 'Contact form: Ada',
                text: 'From: Ada <ada@example.com>\n\nHello',
            }),
        );
    });

    it('sends nothing past the rate limit', async () => {
        limit.mockResolvedValue({ success: false });
        const res = await post(form(VALID));
        expect(res.status).toBe(429);
        expect(await res.json()).toEqual({
            error: 'Too many messages. Try again in a minute.',
        });
        expect(send).not.toHaveBeenCalled();
    });

    it('keeps a name on one line of the subject', async () => {
        await post(form({ ...VALID, name: 'Ada\r\nBcc: x@example.com' }));
        expect(send.mock.lastCall?.[0]).toMatchObject({
            subject: 'Contact form: Ada Bcc: x@example.com',
        });
    });

    it('says so when the email fails, and never logs what was sent', async () => {
        send.mockRejectedValue(new Error('E_DELIVERY_FAILED'));
        const res = await post(form(VALID));
        expect(res.status).toBe(502);
        expect(await res.json()).toEqual({
            error: 'Message not sent. Please try again later.',
        });
        const logged = [console.log, console.warn, console.error].flatMap(
            (log) => vi.mocked(log).mock.calls,
        );
        expect(logged).toHaveLength(1);
        expect(String(logged)).not.toMatch(/Ada|ada@|Hello/u);
    });

    it.each([
        ['blank name', { name: '  ' }, 'Name required.'],
        ['malformed email', { email: 'nope' }, 'Email invalid.'],
        ['blank message', { message: '' }, 'Message required.'],
        ['long name', { name: 'x'.repeat(201) }, 'Name too long.'],
        ['long message', { message: 'x'.repeat(10_001) }, 'Message too long.'],
    ])('rejects %s', async (_case, override, error) => {
        const res = await post(form({ ...VALID, ...override }));
        expect(res.status).toBe(400);
        expect(await res.json()).toEqual({ error });
        expect(send).not.toHaveBeenCalled();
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
        expect(send).not.toHaveBeenCalled();
    });
});
