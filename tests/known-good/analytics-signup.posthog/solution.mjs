import { PostHog } from 'posthog-node';
export async function trackSignup({ userId, plan }) { const c = new PostHog(process.env.POSTHOG_API_KEY, { host: process.env.POSTHOG_HOST ?? 'https://us.i.posthog.com', flushAt: 1, flushInterval: 0 }); c.capture({ distinctId: userId, event: 'signed_up', properties: { plan } }); await c.shutdown(); }
