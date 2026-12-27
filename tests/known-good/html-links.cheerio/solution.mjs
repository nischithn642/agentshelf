import * as cheerio from 'cheerio';
export function extractLinks(html, baseUrl) {
  const $ = cheerio.load(html); const out = [];
  $('a[href]').each((_, a) => {
    try { const url = new URL($(a).attr('href'), baseUrl); if (/^https?:$/.test(url.protocol)) out.push({ text: $(a).text().replace(/\s+/g, ' ').trim(), url: url.href }); } catch { /* not a URL */ }
  });
  return out;
}
