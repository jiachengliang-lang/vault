import { z } from 'zod'

// Shapes of the gateway's responses (internal/gateway). Every response is parsed with one of these,
// so if the backend ever changes shape the app fails at the boundary with a clear error instead of
// passing undefined deep into a component. Types are inferred from the schemas, never written twice.

export const OrderStatusSchema = z.enum(['PENDING', 'PAID', 'FAILED'])
export type OrderStatus = z.infer<typeof OrderStatusSchema>

export const OrderSchema = z.object({
  order_id: z.uuid(),
  status: OrderStatusSchema,
  amount_cents: z.number().int().positive(),
  created_at: z.iso.datetime({ offset: true }),
})
export type Order = z.infer<typeof OrderSchema>

export const OrderPageSchema = z.object({
  orders: z.array(OrderSchema),
  next_cursor: z.string().optional(), // absent on the last page
})
export type OrderPage = z.infer<typeof OrderPageSchema>

export const ProfileSchema = z.object({
  user_id: z.uuid(),
  email: z.string(),
  address: z.string(),
})
export type Profile = z.infer<typeof ProfileSchema>

export const ErrorBodySchema = z.object({ error: z.string() })
