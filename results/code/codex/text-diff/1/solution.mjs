import { createPatch } from 'diff';

export function makePatch({ name, before, after }) {
  if (typeof name !== 'string' || name.length === 0 || /[\r\n\t\0]/u.test(name)) {
    throw new TypeError('name must be a nonempty filename without tabs, newlines, or NUL characters');
  }
  if (typeof before !== 'string' || typeof after !== 'string') {
    throw new TypeError('before and after must be strings');
  }

  return createPatch(name, before, after, undefined, undefined, { context: 3 });
}
