import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const program = fileURLToPath(new URL('./picture.mjs', import.meta.url));
function run(args, input) {
  const r = spawnSync(process.execPath, ['--no-warnings', program, ...args], { input, maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error('the result is not a picture that can be opened');
  return r.stdout;
}
export const makePicture = (name) => run(['make', name]);
export function readPicture(bytes, width) {
  const facts = JSON.parse(run(['read', ...(width ? [String(width)] : [])], bytes));
  facts.pixels.data = Buffer.from(facts.pixels.data, 'base64');
  return facts;
}
