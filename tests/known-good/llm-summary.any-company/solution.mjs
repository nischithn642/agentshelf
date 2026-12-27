const need = (n) => { const v = process.env[n]?.trim(); if (!v) throw new Error(`Missing ${n}`); return v; };
export async function summarise(text) {
  const r = await fetch(need('LLM_API_URL'), { method: 'POST', headers: { authorization: `Bearer ${need('LLM_API_KEY')}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model: need('LLM_MODEL'), messages: [{ role: 'user', content: `Summarise in one sentence: ${text}` }] }) });
  const c = (await r.json()).choices?.[0]; if (c?.finish_reason !== 'stop') throw new Error('no summary'); return c.message.content;
}
