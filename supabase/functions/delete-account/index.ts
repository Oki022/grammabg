import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const answer = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

const stripe = async (method: 'GET' | 'DELETE', path: string) => {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: { 'Authorization': `Bearer ${Deno.env.get('STRIPE_SECRET_KEY')}` },
  })
  // A subscription or customer that no longer exists cannot charge anybody.
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`Stripe answered ${response.status}`)
  return await response.json()
}

/** Ends every subscription of the account at once, so that a deleted account is never charged. */
const endSubscriptions = async (customerId?: string, subscriptionId?: string) => {
  const ids = new Set<string>()
  if (customerId) {
    const list = await stripe('GET', `subscriptions?customer=${encodeURIComponent(customerId)}&limit=100`)
    for (const { id } of list?.data ?? []) ids.add(id)
  }
  if (subscriptionId && !ids.has(subscriptionId)) {
    const known = await stripe('GET', `subscriptions/${encodeURIComponent(subscriptionId)}`)
    if (known && known.status !== 'canceled' && known.status !== 'incomplete_expired') ids.add(subscriptionId)
  }
  for (const id of ids) await stripe('DELETE', `subscriptions/${encodeURIComponent(id)}`)
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return answer({ error: 'Method not allowed' }, 405)

  try {
    // Only the signed-in account can be deleted, never an id from the request body.
    const supabaseAdmin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SERVICE_ROLE_KEY')!)
    const token = (req.headers.get('Authorization') || '').replace('Bearer ', '')
    const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token)
    if (authError || !user) return answer({ error: 'Unauthorized' }, 401)

    const { confirm } = await req.json().catch(() => ({}))
    if (confirm !== true) return answer({ error: 'Not confirmed' }, 400)

    // The payments end first. When that fails, the account stays and the user can try again.
    await endSubscriptions(user.app_metadata?.stripe_customer_id, user.app_metadata?.stripe_subscription_id)

    for (const [table, column, value] of [
      ['history', 'user_id', user.id],
      ['user_credits', 'user_id', user.id],
      ['usage_days', 'subject', `u:${user.id}`],
      ['profiles', 'id', user.id],
    ]) {
      const { error } = await supabaseAdmin.from(table).delete().eq(column, value)
      if (error) throw new Error(`${table}: ${error.message}`)
    }

    const { error } = await supabaseAdmin.auth.admin.deleteUser(user.id)
    if (error) throw new Error(error.message)

    return answer({ deleted: true })
  } catch (error) {
    console.error('Account deletion error:', error instanceof Error ? error.message : error)
    return answer({ error: 'Deletion failed' }, 500)
  }
})
