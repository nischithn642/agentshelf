import sanitizeHtml from 'sanitize-html';
export const cleanComment = (html) => sanitizeHtml(html, { allowedTags: ['b', 'i', 'p', 'a'], allowedAttributes: { a: ['href'] }, allowedSchemes: ['http', 'https', 'mailto'] });
