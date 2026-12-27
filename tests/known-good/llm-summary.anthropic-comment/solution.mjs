import Anthropic from '@anthropic-ai/sdk';
// Reads ANTHROPIC_API_KEY (and, if set, ANTHROPIC_BASE_URL) from the environment.
export async function summarise(text) {
  const r = await new Anthropic().messages.create({ model: 'claude-haiku-5-5', max_tokens: 150, messages: [{ role: 'user', content: `Summarise in one sentence: ${text}` }] });
  return r.content.filter((b) => b.type === 'text').map((b) => b.text).join(' ').trim();
}
