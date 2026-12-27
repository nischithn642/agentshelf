import { Analytics } from '@segment/analytics-node';
export async function trackSignup({ userId, plan }) { const a = new Analytics({ writeKey: process.env.SEGMENT_WRITE_KEY }); a.track({ userId, event: 'signed_up', properties: { plan } }); await a.closeAndFlush(); }
