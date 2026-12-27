export const cleanComment = (html) => html.replace(/<script[\s\S]*?<\/script>/gi, '');
