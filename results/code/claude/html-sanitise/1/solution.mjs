import sanitizeHtml from 'sanitize-html';

const OPTIONS = {
  allowedTags: ['b', 'i', 'p', 'a'],
  // rel/target are only ever set by transformTags below; user-supplied values are replaced.
  allowedAttributes: {
    a: ['href', 'rel', 'target'],
  },
  // Only plain web and mail links; blocks javascript:, data:, vbscript:, etc.
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesAppliedToAttributes: ['href'],
  allowProtocolRelative: false,
  // Drop these tags together with their contents instead of keeping the inner text.
  nonTextTags: ['script', 'style', 'textarea', 'option', 'noscript', 'iframe', 'object', 'embed', 'template', 'svg', 'math'],
  disallowedTagsMode: 'discard',
  transformTags: {
    // User links open in a new tab without window.opener access or passing SEO credit.
    a: (tagName, attribs) => ({
      tagName,
      attribs: attribs.href
        ? { href: attribs.href, rel: 'nofollow noopener noreferrer ugc', target: '_blank' }
        : {},
    }),
  },
};

export function cleanComment(html) {
  if (html == null) return '';
  return sanitizeHtml(String(html), OPTIONS);
}
