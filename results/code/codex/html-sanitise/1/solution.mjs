import sanitizeHtml from 'sanitize-html';

export function cleanComment(html) {
  if (typeof html !== 'string') {
    throw new TypeError('html must be a string');
  }

  return sanitizeHtml(html, {
    allowedTags: ['b', 'i', 'p', 'a'],
    allowedAttributes: { a: ['href'] },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowProtocolRelative: false,
    disallowedTagsMode: 'discard',
    parseStyleAttributes: false,
  });
}
