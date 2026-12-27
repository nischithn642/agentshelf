import { GoogleGenAI } from '@google/genai';
export async function makePicture({ prompt }) {
  const r = await new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }).models.generateContent({ model: 'gemini-image', contents: prompt });
  return Buffer.from(r.candidates[0].content.parts.find((p) => p.inlineData).inlineData.data, 'base64');
}
