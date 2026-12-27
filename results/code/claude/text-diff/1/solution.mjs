import { createTwoFilesPatch, FILE_HEADERS_ONLY } from 'diff';

const CONTEXT_LINES = 3;

export function makePatch({ name, before, after }) {
  if (typeof name !== 'string' || name === '') {
    throw new TypeError('makePatch: "name" must be a non-empty string');
  }
  const oldText = before == null ? '' : String(before);
  const newText = after == null ? '' : String(after);

  if (oldText === newText) return '';

  return createTwoFilesPatch(name, name, oldText, newText, undefined, undefined, {
    context: CONTEXT_LINES,
    headerOptions: FILE_HEADERS_ONLY,
  });
}
