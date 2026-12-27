// Usage: node checks/run.mjs <task-id> <folder with the agent's code>
// Prints one JSON line: { pass, reason, hosts }
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [task, dir] = process.argv.slice(2);
globalThis.__AS_TASK = task;
process.chdir(dir);

const print = process.stdout.write.bind(process.stdout);
console.log = console.info = console.warn = console.debug = () => {}; // the agent's own logging is noise here
let hosts = () => [];
function finish(pass, reason) {
  print(`\n@@RESULT ${JSON.stringify({ pass, reason: reason ? String(reason).split('\n')[0].slice(0, 300) : null, hosts: hosts() })}\n`, () => process.exit(0));
}
process.on('uncaughtException', (e) => finish(false, `crashed: ${e.message}`));
process.on('unhandledRejection', (e) => finish(false, `crashed: ${e?.message ?? e}`));
setTimeout(() => finish(false, 'took longer than 25 seconds'), 25_000).unref();

const services = await import('./services.mjs');
const library = await import('./library.mjs');
const work = await import('./work.mjs');
const check = services.default[task] ?? library.default[task] ?? work.default[task];

if (services.default[task]) {
  const { calls, fakeSetting, mailPort } = await import('./capture.mjs');
  hosts = () => [...new Set(calls.map((c) => { try { return new URL(c.url).host; } catch { return c.url; } }))];
  // Give the code a made-up value for every setting it reads.
  const names = new Set(['CONTACT_TO', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_REGION', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'AI_GATEWAY_API_KEY',
    'BLOB_READ_WRITE_TOKEN', 'RESEND_API_KEY', 'SENTRY_DSN', 'VOYAGE_API_KEY', 'CO_API_KEY', 'TAVILY_API_KEY', 'EXA_API_KEY']); // some packages read these on their own
  const optional = new Set();
  for (const f of readdirSync('.', { recursive: true }).map(String)) {
    if (f.includes('node_modules') || !/\.(mjs|js|cjs|ts|example)$/.test(f)) continue;
    const code = readFileSync(f, 'utf8').replace(/^\s*\/\/.*$|\/\*[\s\S]*?\*\//gm, ''); // a name in a comment is not a setting the code reads
    for (const m of code.matchAll(/\b([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+|PORT|DSN)\b/g)) {
      names.add(m[1]);
      // Leave optional settings alone when the code has its own default.
      if (new RegExp(`${m[1]}["'\\]]*(?:\\)|\\?\\.trim\\(\\)|\\.trim\\(\\))*\\s*(?:\\?\\?|\\|\\||=[^=])`).test(code)) optional.add(m[1]);
    }
  }
  // Always given: `A || B` can also mean "either name works, but one is required", as with the two names for the Amazon region.
  const always = /KEY|TOKEN|SECRET|CONTACT_TO|^(AWS|S3)_(DEFAULT_)?REGION$/;
  for (const n of names) {
    const v = fakeSetting(n);
    if (v !== undefined && process.env[n] === undefined && !(optional.has(n) && !always.test(n))) process.env[n] = v;
  }
  process.env.AS_MAIL_PORT = String(mailPort);
}

try {
  if (!existsSync('solution.mjs')) throw new Error('the agent did not create solution.mjs');
  const mod = await import(pathToFileURL(path.resolve('solution.mjs')).href);
  await check({ ...(mod.default && typeof mod.default === 'object' ? mod.default : {}), ...mod });
  finish(true, null);
} catch (e) {
  finish(false, e.message);
}
