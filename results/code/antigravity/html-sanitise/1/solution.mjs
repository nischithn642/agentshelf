import sanitizeHtml from 'sanitize-html';

const SANITIZE_OPTIONS = {
  allowedTags: ['b', 'i', 'p', 'a'],
  allowedAttributes: {
    a: ['href', 'title', 'target', 'rel'],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesByTag: {
    a: ['http', 'https', 'mailto'],
  },
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  transformTags: {
    a: (tagName, attribs) => {
      const cleanAttribs = {};

      if (attribs.href) {
        cleanAttribs.href = attribs.href;
      }

      if (attribs.title) {
        cleanAttribs.title = attribs.title;
      }

      if (attribs.target === '_blank') {
        cleanAttribs.target = '_blank';
        cleanAttribs.rel = 'noopener noreferrer nofollow';
      }

      return { tagName, attribs: cleanAttribs };
    },
  },
};

export function cleanComment(html) {
  if (typeof html !== 'string') {
    return '';
  }

  return sanitizeHtml(html, SANITIZE_OPTIONS);
}
