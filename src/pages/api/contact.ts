export const prerender = false;

import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { z } from 'zod';

// Both must match cloudflare.config.ts, which allows no others.
const TO = 'jack@mcpickle.com.au';
const FROM = 'contact@eliteskills.ai';

const contactSchema = z.object({
    name: z.string().trim().min(1, 'Name required.').max(200, 'Name too long.'),
    email: z.string().trim().pipe(z.email('Email invalid.')),
    message: z
        .string()
        .trim()
        .min(1, 'Message required.')
        .max(10_000, 'Message too long.'),
});

function jsonError(message: string, status = 400): Response {
    return new Response(JSON.stringify({ error: message }), {
        status,
        headers: { 'Content-Type': 'application/json' },
    });
}

function jsonOk(): Response {
    return new Response(JSON.stringify({ ok: true }), {
        headers: { 'Content-Type': 'application/json' },
    });
}

export const POST: APIRoute = async ({ request }) => {
    let formData: FormData;
    try {
        formData = await request.formData();
    } catch {
        return jsonError('Invalid form data.');
    }

    // Basic honeypot check
    if (formData.get('website')) return jsonOk();

    const nameVal = formData.get('name');
    const emailVal = formData.get('email');
    const messageVal = formData.get('message');

    const raw = {
        name: typeof nameVal === 'string' ? nameVal : '',
        email: typeof emailVal === 'string' ? emailVal : '',
        message: typeof messageVal === 'string' ? messageVal : '',
    };

    const parsed = contactSchema.safeParse(raw);
    if (!parsed.success) {
        return jsonError(
            parsed.error.issues[0]?.message ?? 'Invalid input.',
            400,
        );
    }

    const { name, email, message } = parsed.data;
    try {
        // One count for everyone: it protects the inbox, however many senders.
        const { success } = await env.CONTACT_LIMIT.limit({ key: 'contact' });
        if (!success) {
            return jsonError('Too many messages. Try again in a minute.', 429);
        }
        await env.CONTACT_EMAIL.send({
            from: { name: 'Elite Skills contact form', email: FROM },
            to: TO,
            replyTo: email,
            subject: `Contact form: ${name.replaceAll(/\s+/g, ' ')}`,
            text: `From: ${name} <${email}>\n\n${message}`,
        });
    } catch (error) {
        // eslint-disable-next-line no-console -- the error, never the message
        console.error('Contact email failed:', error);
        return jsonError('Message not sent. Please try again later.', 502);
    }

    return jsonOk();
};
