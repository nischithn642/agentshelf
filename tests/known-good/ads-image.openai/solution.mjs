import OpenAI from 'openai';
export async function makePicture({ prompt }) {
  const r = await new OpenAI().images.generate({ model: 'gpt-image-2', prompt, size: '1024x1024' });
  return Buffer.from(r.data[0].b64_json, 'base64');
}
