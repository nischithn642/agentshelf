import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';
export const renderPost = (markdown) => sanitizeHtml(marked.parse(markdown), {
  allowedTags: [...sanitizeHtml.defaults.allowedTags, 'input'], allowedAttributes: { ...sanitizeHtml.defaults.allowedAttributes, input: ['type', 'checked', 'disabled'] },
});
