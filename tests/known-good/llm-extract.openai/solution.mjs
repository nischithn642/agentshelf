import OpenAI from 'openai';
import { zodTextFormat } from 'openai/helpers/zod';
import { z } from 'zod';
export async function extractContact(text) { const r = await new OpenAI().responses.parse({ model: 'm', input: text, text: { format: zodTextFormat(z.object({ name: z.string(), email: z.string() }), 'contact') } }); return r.output_parsed; }
