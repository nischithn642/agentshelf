import Turndown from 'turndown';
export function toMarkdown(html) {
  const t = new Turndown({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced' }); t.remove(['script', 'style']); return t.turndown(html);
}
