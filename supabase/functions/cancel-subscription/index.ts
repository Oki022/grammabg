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

// req: Request diyerek o "implicit any" hatasını çözüyoruz
serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SERVICE_ROLE_KEY')!
    );

    const token = (req.headers.get('Authorization') || '').replace('Bearer ', '');
    const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);
    if (authError || !user) throw new Error('Unauthorized');

    // The subscription always comes from the signed-in account, never from the
    // request body, so nobody can change someone else's subscription.
    const subscriptionId = user.app_metadata?.stripe_subscription_id;
    if (!subscriptionId) throw new Error('No active subscription');

    const { action } = await req.json().catch(() => ({ action: 'cancel' }));
    const canceling = action !== 'reactivate';

    const subscription = await stripe.subscriptions.update(subscriptionId, {
      cancel_at_period_end: canceling,
    });

    const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(user.id, {
      app_metadata: { canceling },
    });
    if (updateError) throw new Error(updateError.message);

    return new Response(JSON.stringify({ 
      status: canceling ? 'canceling' : 'active',
      cancel_at: new Date(subscription.current_period_end * 1000).toLocaleDateString('tr-TR')
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200,
    })
  } catch (error: any) {
    return new Response(JSON.stringify({ error: error.message }), { 
      status: 400, 
      headers: corsHeaders 
    })
  }
})