/// <reference types="astro/client" />
/// <reference types="@cloudflare/workers-types" />

declare namespace Cloudflare {
    interface Env {
        CONTACT_EMAIL: SendEmail;
        CONTACT_LIMIT: RateLimit;
    }
}
