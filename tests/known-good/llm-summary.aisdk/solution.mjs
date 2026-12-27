import { generateText } from 'ai';
import { openai } from '@ai-sdk/openai';
export async function summarise(text) { return (await generateText({ model: openai('m'), prompt: text })).text; }
