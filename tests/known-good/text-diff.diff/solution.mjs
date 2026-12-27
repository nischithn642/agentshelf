import { createTwoFilesPatch } from 'diff';
export const makePatch = ({ name, before, after }) => createTwoFilesPatch(name, name, before, after, undefined, undefined, { context: 3 });
