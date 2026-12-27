import { z } from 'zod';
const Env = z.object({ PORT: z.coerce.number().int().min(1).max(65535).default(3000), DEBUG: z.stringbool().default(false), DATABASE_URL: z.url() });
export function loadConfig(env) {
  const r = Env.safeParse(env);
  if (!r.success) throw new Error(r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  return { port: r.data.PORT, debug: r.data.DEBUG, databaseUrl: r.data.DATABASE_URL };
}
