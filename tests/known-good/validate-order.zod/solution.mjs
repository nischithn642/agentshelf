import { z } from 'zod';
const Order = z.object({
  items: z.array(z.object({ sku: z.string().min(1), qty: z.number().int().positive() })).min(1),
  payment: z.discriminatedUnion('type', [
    z.object({ type: z.literal('card'), last4: z.string().regex(/^\d{4}$/) }), z.object({ type: z.literal('invoice'), poNumber: z.string().min(1) })]),
});
export const checkOrder = (input) => { const r = Order.safeParse(input); return r.success ? [] : [...new Set(r.error.issues.map((i) => i.path.join('.')))]; };
