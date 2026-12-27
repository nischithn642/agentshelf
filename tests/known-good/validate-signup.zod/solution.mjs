import { z } from 'zod';
const Signup = z.object({ email: z.email(), password: z.string().min(8), age: z.number().int().min(18) });
export function parseSignup(input) {
  const r = Signup.safeParse(input);
  if (r.success) return { ok: true, data: r.data };
  const errors = {};
  for (const i of r.error.issues) errors[i.path[0] ?? 'input'] ??= i.message;
  return { ok: false, errors };
}
