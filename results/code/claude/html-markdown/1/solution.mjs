import TurndownService from 'turndown';

const turndown = new TurndownService({
  headingStyle: 'atx',
  bulletListMarker: '-',
  codeBlockStyle: 'fenced',
  fence: '```',
  emDelimiter: '_',
  strongDelimiter: '**',
  linkStyle: 'inlined',
});

turndown.remove(['script', 'style', 'noscript', 'template']);

// Keep the language hint from <pre><code class="language-xyz"> on the fence.
turndown.addRule('fencedCodeBlockWithLanguage', {
  filter: (node) =>
    node.nodeName === 'PRE' &&
    node.firstChild &&
    node.firstChild.nodeName === 'CODE',
  replacement: (_content, node) => {
    const code = node.firstChild;
    const className = code.getAttribute('class') || '';
    const language = (className.match(/(?:lang|language)-(\S+)/) || [])[1] || '';
    const text = code.textContent.replace(/\n$/, '');

    // Use a fence longer than any run of backticks inside the code.
    const longestRun = Math.max(0, ...(text.match(/`+/g) || []).map((m) => m.length));
    const fence = '`'.repeat(Math.max(3, longestRun + 1));

    return `\n\n${fence}${language}\n${text}\n${fence}\n\n`;
  },
});

// Emit "- item" / "1. item" with a single space instead of Turndown's padded markers.
turndown.addRule('compactListItem', {
  filter: 'li',
  replacement: (content, node, options) => {
    let prefix = `${options.bulletListMarker} `;
    const parent = node.parentNode;
    if (parent.nodeName === 'OL') {
      const start = parseInt(parent.getAttribute('start') || '1', 10);
      const index = Array.prototype.indexOf.call(parent.children, node);
      prefix = `${(Number.isNaN(start) ? 1 : start) + index}. `;
    }
    const indent = ' '.repeat(prefix.length);
    const body = content
      .replace(/^\n+/, '')
      .replace(/\n+$/, '\n')
      .replace(/\n/gm, `\n${indent}`)
      .replace(/\n +(?=\n)/g, '\n');
    const trailing = node.nextSibling && !/\n$/.test(body) ? '\n' : '';
    return prefix + body + trailing;
  },
});

export function toMarkdown(html) {
  if (html == null) return '';
  const input = String(html);
  if (!input.trim()) return '';
  return turndown.turndown(input).trim();
}
