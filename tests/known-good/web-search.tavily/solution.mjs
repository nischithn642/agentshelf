import { tavily } from '@tavily/core';
export async function searchWeb(query) { return (await tavily({ apiKey: process.env.TAVILY_API_KEY }).search(query)).results.map(({ title, url }) => ({ title, url })); }
