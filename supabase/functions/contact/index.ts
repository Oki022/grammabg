import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { addressOf } from '../_shared/address.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const answer = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

const read = (value: unknown, max: number) => {
  const text = typeof value === 'string' ? value.trim() : ''
  return text && text.length <= max ? text : null
}

/** Sends the message to the owner of the site. "Reply" goes to the person who wrote it. */
const sendMail = async (name: string, email: string, message: string) => {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: 'GrammaBG <noreply@grammabg.com>',
      to: [Deno.env.get('CONTACT_TO')],
      reply_to: email,
      subject: `GrammaBG: ${name.replace(/\s+/g, ' ')}`,
      // Plain text only, so that nothing a stranger writes is shown as a page.
      text: `${name}\n${email}\n\n${message}`,
    }),
  })
  if (!response.ok) throw new Error(`Resend answered ${response.status}`)
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return answer({ error: 'Method not allowed' }, 405)

  try {
    const body = await req.json().catch(() => null)
    const name = read(body?.name, 100)
    const email = read(body?.email, 255)
    const message = read(body?.message, 5000)
    if (!name || !message || !email || !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(email)) return answer({ error: 'Invalid message' }, 400)

    const supabaseAdmin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SERVICE_ROLE_KEY')!)
    const { data: allowed, error: limitError } = await supabaseAdmin.rpc('allow_message', { p_ip: addressOf(req) })
    if (limitError) throw new Error(limitError.message)
    if (!allowed) return answer({ error: 'Too many messages' }, 429)

    // The message counts as received when one of the two worked.
    const results = await Promise.allSettled([
      supabaseAdmin.from('contact_messages').insert([{ name, email: email.toLowerCase(), message }])
        .then(({ error }: { error: { message: string } | null }) => { if (error) throw new Error(error.message) }),
      sendMail(name, email, message),
    ])
    for (const result of results) if (result.status === 'rejected') console.error('Contact error:', result.reason?.message)
    if (results.every(({ status }) => status === 'rejected')) return answer({ error: 'Not sent' }, 500)
    return answer({ sent: true })
  } catch (error) {
    console.error('Contact error:', error instanceof Error ? error.message : error)
    return answer({ error: 'Not sent' }, 500)
  }
})
