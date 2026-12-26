import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import Stripe from "https://esm.sh/stripe@12.0.0?target=deno"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') || '', {
  httpClient: Stripe.createFetchHttpClient(),
})

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const SITE = 'https://grammabg.com'
const OWN_ORIGIN = /^https:\/\/(www\.)?grammabg\.com$|^https:\/\/grammabg-[a-z0-9-]+-oki022s-projects\.vercel\.app$|^http:\/\/localhost:\d+$/

// The price is decided here, never by the browser. src/lib/plans.ts shows the same amounts.
const PLANS = {
  monthly: { cents: 299, interval: 'month' },
  yearly: { cents: 1999, interval: 'year' },
} as const

const answer = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    // The buyer is the signed-in account, never an id from the request body.
    const supabaseAdmin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SERVICE_ROLE_KEY')!)
    const token = (req.headers.get('Authorization') || '').replace('Bearer ', '')
    const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token)
    if (authError || !user) return answer({ error: 'Unauthorized' }, 401)
    if (user.app_metadata?.plan === 'pro' || user.app_metadata?.plan === 'yearly') {
      return answer({ error: 'Already subscribed' }, 409)
    }

    const { period } = await req.json().catch(() => ({}))
    if (period !== 'monthly' && period !== 'yearly') return answer({ error: 'Unknown plan' }, 400)
    const { cents, interval } = PLANS[period as keyof typeof PLANS]

    const origin = req.headers.get('origin') ?? ''
    const site = OWN_ORIGIN.test(origin) ? origin : SITE

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      line_items: [{
        quantity: 1,
        price_data: {
          currency: 'eur',
          unit_amount: cents,
          recurring: { interval },
          product_data: { name: 'GrammaBG Pro' },
        },
      }],
      client_reference_id: user.id,
      customer_email: user.email,
      success_url: `${site}/?success=true`,
      cancel_url: `${site}/?canceled=true`,
    })

    return answer({ url: session.url })
  } catch (error) {
    console.error('Checkout error:', error instanceof Error ? error.message : error)
    return answer({ error: 'Checkout failed' }, 500)
  }
})
