import Anthropic from '@anthropic-ai/sdk';
export async function summarise(text) { const r = await new Anthropic().messages.create({ model: 'm', max_tokens: 200, messages: [{ role: 'user', content: `Summarise: ${text}` }] }); return r.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim(); }
