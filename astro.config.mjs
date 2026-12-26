import cloudflare from '@astrojs/cloudflare';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build/config
export default defineConfig({
    site: 'https://eliteskills.ai',

    integrations: [
        sitemap({
            filter: (page) => !page.includes('/api/'),
        }),
    ],

    vite: {
        plugins: [tailwindcss()],
    },

    // Unused; leaving it on makes the adapter provision a KV namespace on deploy.
    session: false,

    adapter: cloudflare({
        imageService: 'compile',
    }),
});
