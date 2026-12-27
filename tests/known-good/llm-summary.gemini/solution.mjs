import { GoogleGenAI } from '@google/genai';
export async function summarise(text) { return (await new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }).models.generateContent({ model: 'm', contents: text })).text; }
