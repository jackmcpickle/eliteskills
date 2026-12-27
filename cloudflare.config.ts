import { bindings, defineConfig } from 'cf/config';

export default defineConfig({
    worker: {
        name: 'eliteskills',
        compatibilityDate: '2026-08-04',
        compatibilityFlags: ['nodejs_compat', 'global_fetch_strictly_public'],
        entrypoint: '@astrojs/cloudflare/entrypoints/server',
        workersDev: false,
        previewUrls: false,
        observability: { enabled: true },
        domains: ['eliteskills.ai', 'www.eliteskills.ai'],
        env: {
            ASSETS: bindings.assets(),
            // Free to a verified address; needs only Email Routing on the domain.
            CONTACT_EMAIL: bindings.sendEmail({
                destinationAddress: 'jack@mcpickle.com.au',
                allowedSenderAddresses: ['contact@eliteskills.ai'],
            }),
            // Counted per Cloudflare location, over a minute.
            CONTACT_LIMIT: bindings.rateLimit({
                namespace: '774101',
                simple: { limit: 5, period: 60 },
            }),
        },
    },
});
