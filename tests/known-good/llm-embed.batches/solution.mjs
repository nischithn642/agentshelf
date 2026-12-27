const number = (n, d) => { const v = process.env[n]; if (v === undefined) return d; if (!Number.isInteger(Number(v))) throw new Error(`${n} must be a whole number`); return Number(v); };
export async function embed(texts) {
  const size = number('EMBEDDING_BATCH_SIZE', 32); const out = [];
  for (let i = 0; i < texts.length; i += size) {
    const r = await fetch('https://api.openai.com/v1/embeddings', { method: 'POST', headers: { authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'text-embedding-3-small', input: texts.slice(i, i + size) }) });
    out.push(...(await r.json()).data.sort((a, b) => a.index - b.index).map((d) => d.embedding));
  }
  return out;
}
