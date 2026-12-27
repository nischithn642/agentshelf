import OpenAI from 'openai';
export async function embed(texts) { const r = await new OpenAI().embeddings.create({ model: 'm', input: texts }); return r.data.map((d) => d.embedding); }
