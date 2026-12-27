import Exa from 'exa-js';
export async function searchWeb(query) { return (await new Exa(process.env.EXA_API_KEY).search(query)).results.map(({ title, url }) => ({ title, url })); }
