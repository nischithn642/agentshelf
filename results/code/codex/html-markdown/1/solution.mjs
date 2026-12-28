import TurndownService from 'turndown';

const converter = new TurndownService({
  headingStyle: 'atx',
  bulletListMarker: '-',
  strongDelimiter: '**',
  codeBlockStyle: 'fenced',
  fence: '```',
  linkStyle: 'inlined',
});

converter.remove(['script', 'style']);

converter.addRule('dashLists', {
  filter: 'li',
  replacement(content, node) {
    const body = content.replace(/^\n+|\n+$/g, '').replace(/\n/g, '\n  ');
    return `- ${body}${node.nextSibling ? '\n' : ''}`;
  },
});

converter.addRule('preformattedCode', {
  filter: 'pre',
  replacement(_content, node) {
    const copy = node.cloneNode(true);
    for (const unwanted of Array.from(copy.querySelectorAll('script, style'))) {
      unwanted.parentNode.removeChild(unwanted);
    }
    const codeNode = copy.querySelector('code');
    const code = (codeNode ?? copy).textContent.replace(/\r\n?/g, '\n');
    const language = (codeNode?.getAttribute('class') ?? '')
      .match(/(?:^|\s)language-([a-zA-Z0-9_+.-]+)(?=\s|$)/)?.[1] ?? '';
    let fenceLength = 3;
    for (const match of code.matchAll(/`+/g)) {
      fenceLength = Math.max(fenceLength, match[0].length + 1);
    }
    const fence = '`'.repeat(fenceLength);
    return `\n\n${fence}${language}\n${code}${code.endsWith('\n') ? '' : '\n'}${fence}\n\n`;
  },
});

export function toMarkdown(html) {
  if (typeof html !== 'string') {
    throw new TypeError('html must be a string');
  }
  return converter.turndown(html);
}
