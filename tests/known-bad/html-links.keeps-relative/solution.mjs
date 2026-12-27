export const extractLinks = (html) => [...html.matchAll(/<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => ({ text: m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(), url: m[1] }));
