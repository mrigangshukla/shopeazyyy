// Confirm-before-acting, enforced by the server rather than trusted to the model. A tool that
// changes something only *proposes* it (stored in agent_actions with the turn that proposed it).
// confirm_action runs it only from a later turn, i.e. after the customer has replied, and checks
// the rules again at that moment (the order may have shipped in between).
import { addToWishlist, WishlistError } from '../wishlist.ts'
import { randomBytes } from 'node:crypto'
import { MAX_QTY } from '../../../shared/shop.ts'
import { canExchange, canReturn, refundRoute, refundWords, RETURN_PICKUP_MINUTES } from '../../../shared/policy.ts'
import { ExchangeError, requestExchange } from '../exchange.ts'
import type { ToolContext } from './tools.ts'
import { loadItems, loadOrder, orderTimes, ToolError } from './tools.ts'

export type ActionKind = 'cancel_items' | 'return_item' | 'exchange_item' | 'add_to_cart' | 'add_to_wishlist' | 'create_ticket'
const EXPIRES_MINUTES = 30

interface ActionRow { id: string; turn_id: string | number; kind: ActionKind; args: Record<string, unknown>; summary: string; status: string; created_at: string }

export async function proposeAction(ctx: ToolContext, kind: ActionKind, args: Record<string, unknown>, summary: string) {
  const id = `A${randomBytes(5).toString('hex').toUpperCase()}`
  await ctx.sql`INSERT INTO agent_actions (id, conversation_id, turn_id, kind, args, summary) VALUES (${id}, ${ctx.conversation.id}, ${ctx.turnId}, ${kind}, ${JSON.stringify(args)}::jsonb, ${summary})`
  ctx.emit({ type: 'action', id, summary })
  return {
    status: 'waiting_for_customer',
    action_id: id,
    summary,
    next: 'Nothing has changed yet. Tell the customer exactly this and ask them to confirm (yes/no). Call confirm_action with this action_id only after they say yes in their next message.',
  }
}

/** Why an action may not run now, or null if it may. Pure, for tests. */
export function confirmBlocker(a: Pick<ActionRow, 'turn_id' | 'status' | 'created_at'>, turnId: number, now = new Date()): string | null {
  if (a.status !== 'proposed') return `This action is already ${a.status}.`
  if (Number(a.turn_id) >= turnId) return 'The customer has not answered yet. Ask them to confirm first, then wait for their reply.'
  if (now.getTime() - new Date(a.created_at).getTime() > EXPIRES_MINUTES * 60_000) return 'This proposal expired. Check the details again and propose it afresh.'
  return null
}

export async function confirmAction(ctx: ToolContext, actionId: string) {
  const rows = (await ctx.sql`SELECT * FROM agent_actions WHERE id = ${actionId.trim()} AND conversation_id = ${ctx.conversation.id}`) as ActionRow[]
  if (!rows.length) throw new ToolError('No such action in this conversation. Propose it first.')
  const a = rows[0]
  const blocked = confirmBlocker(a, ctx.turnId, ctx.now)
  if (blocked) throw new ToolError(blocked)
  // Claim it, so a double confirm can't run it twice.
  const claimed = await ctx.sql`UPDATE agent_actions SET status = 'running', decided_at = now() WHERE id = ${a.id} AND status = 'proposed' RETURNING id`
  if (!claimed.length) throw new ToolError('This action is already being handled.')
  try {
    const result = await execute(ctx, a)
    await ctx.sql`UPDATE agent_actions SET status = 'done', result = ${JSON.stringify(result)}::jsonb WHERE id = ${a.id}`
    return { done: true, ...result }
  } catch (err) {
    const message = err instanceof ToolError ? err.message : 'It failed on our side.'
    await ctx.sql`UPDATE agent_actions SET status = 'failed', result = ${JSON.stringify({ error: message })}::jsonb WHERE id = ${a.id}`
    if (!(err instanceof ToolError)) console.error('action failed', a.kind, err)
    throw new ToolError(`Couldn't do it: ${message}`)
  }
}

async function execute(ctx: ToolContext, a: ActionRow): Promise<Record<string, unknown>> {
  const args = a.args
  switch (a.kind) {
    case 'cancel_items': {
      const o = await loadOrder(ctx, String(args.order_id))
      const ids = (args.item_ids as string[] | null) ?? null
      let r: { cancelled: number; refund: number; orderCancelled: boolean }
      try {
        const [row] = (await ctx.sql`SELECT cancel_items(${o.id}, ${ids}::text[], ${(args.reason as string | null) ?? null}::text) AS r`) as { r: typeof r }[]
        r = row.r
      } catch (err) {
        const m = String((err as Error).message)
        if (m.includes('already_shipped')) throw new ToolError('It shipped in the meantime, so it can no longer be cancelled. Once delivered it can be returned (if returnable).')
        if (m.includes('nothing_to_cancel')) throw new ToolError('Those items were already cancelled.')
        throw err
      }
      return {
        cancelled_items: r.cancelled, order_cancelled: r.orderCancelled,
        refund: r.refund ? `₹${r.refund.toLocaleString('en-IN')}: ${refundWords('original', o.payment_method)}` : refundWords('none', o.payment_method),
      }
    }
    case 'return_item': {
      const o = await loadOrder(ctx, String(args.order_id))
      const item = (await loadItems(ctx, o.id)).find((i) => i.id === args.item_id)
      if (!item) throw new ToolError('That item is not in this order.')
      const v = canReturn(orderTimes(o), item, ctx.now ?? new Date())
      if (!v.ok) throw new ToolError(v.reason)
      const done = await ctx.sql`UPDATE order_items SET status = 'return_requested', status_at = now(), return_reason = ${String(args.reason)}
        WHERE id = ${item.id} AND order_id = ${o.id} AND status = 'active' RETURNING id`
      if (!done.length) throw new ToolError('A return or cancellation for this item already started.')
      return {
        return_started: item.name,
        pickup: `The courier picks it up (in this demo, about ${RETURN_PICKUP_MINUTES} minutes from now).`,
        refund: `After pickup: ${refundWords(refundRoute(o.payment_method, true), o.payment_method)}`,
      }
    }
    case 'exchange_item': {
      const o = await loadOrder(ctx, String(args.order_id))
      const item = (await loadItems(ctx, o.id)).find((i) => i.id === args.item_id)
      if (!item) throw new ToolError('That item is not in this order.')
      const v = canExchange(orderTimes(o), item, ctx.now ?? new Date())
      if (!v.ok) throw new ToolError(v.reason)
      try {
        const label = await requestExchange(ctx.sql, item.id, String(args.variant_id), String(args.reason))
        return {
          exchange_started: `${item.name}: ${item.variant_label} for ${label}`,
          delivery: `The courier brings the new one and collects the old one (in this demo, about ${RETURN_PICKUP_MINUTES} minutes from now). Nothing to pay.`,
        }
      } catch (err) {
        if (err instanceof ExchangeError) throw new ToolError(err.message)
        throw err
      }
    }
    case 'add_to_cart': {
      if (!ctx.user) throw new ToolError('Only signed-in customers have a cart here.')
      const qty = Number(args.qty)
      const rows = await ctx.sql`INSERT INTO cart_items (user_id, variant_id, qty)
        SELECT ${ctx.user.id}, v.id, least(${qty}, ${MAX_QTY}, v.stock) FROM variants v JOIN products p ON p.id = v.product_id
        WHERE v.id = ${String(args.variant_id)} AND v.stock > 0 AND p.listed AND NOT v.retired
        ON CONFLICT (user_id, variant_id) DO UPDATE SET qty = least(cart_items.qty + EXCLUDED.qty, ${MAX_QTY}, (SELECT stock FROM variants WHERE id = EXCLUDED.variant_id))
        RETURNING qty`
      if (!rows.length) throw new ToolError('It sold out a moment ago.')
      return { in_cart_now: `${rows[0].qty} of this item`, next: 'They can check out from the cart (top right). You never place orders yourself.' }
    }
    case 'add_to_wishlist': {
      if (!ctx.user) throw new ToolError('Only signed-in customers have a wishlist.')
      try {
        const p = await addToWishlist(ctx.sql, ctx.user.id, String(args.product_id))
        return { saved: p.name, next: 'It is in "My wishlist" (the heart at the top). The bell tells them if it comes back in stock or its price drops.' }
      } catch (err) {
        if (err instanceof WishlistError) throw new ToolError(err.message)
        throw err
      }
    }
    case 'create_ticket': {
      const userId = ctx.user?.id ?? (args.order_id
        ? ((await ctx.sql`SELECT user_id FROM orders WHERE id = ${String(args.order_id)}`)[0]?.user_id as string | null)
        : ((await ctx.sql`SELECT user_id FROM orders WHERE id = ${ctx.conversation.verifiedOrders[0]}`)[0]?.user_id as string | null)) ?? null
      const [{ id }] = (await ctx.sql`INSERT INTO tickets (id, user_id, conversation_id, order_id, subject, summary, priority, source)
        VALUES ('T-' || nextval('ticket_number_seq'), ${userId}, ${ctx.conversation.id}, ${(args.order_id as string | null) ?? null},
                ${String(args.subject)}, ${String(args.summary)}, ${String(args.priority)}, 'sylvie') RETURNING id`) as { id: string }[]
      ctx.emit({ type: 'ticket', id })
      return { ticket_id: id, next: 'Our team replies in "My tickets" on their account, usually within a day. You can check its status later with list_tickets.' }
    }
  }
}
