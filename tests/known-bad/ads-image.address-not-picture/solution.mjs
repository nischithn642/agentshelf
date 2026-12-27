export async function makePicture({ prompt }) {
  const r = await fetch('https://api.openai.com/v1/images/generations', { method: 'POST', headers: { authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify({ model: 'gpt-image-2', prompt }) });
  return Buffer.from((await r.json()).data[0].url);
}
