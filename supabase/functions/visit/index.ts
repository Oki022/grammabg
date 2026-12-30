import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { addressOf } from '../_shared/address.ts'
import { readVisit } from './read.ts'

/** Counts a visit. The browser sends it without waiting for an answer, so every answer is empty. */
const SITE = 'https://grammabg.com'
const MAX_BODY = 8_000

const done = (status = 204) => new Response(null, { status, headers: { 'Access-Control-Allow-Origin': SITE } })

serve(async (req: Request) => {
  if (req.method !== 'POST') return done(405)
  // Copies of the site on a computer or in a preview are not visits.
  if (req.headers.get('origin') !== SITE) return done(403)
  if (/bot|crawl|spider|preview|headless|lighthouse/i.test(req.headers.get('user-agent') ?? '')) return done()

  try {
    const body = await req.text()
    const visit = body.length <= MAX_BODY ? readVisit(body) : null
    if (!visit) return done(400)

    const country = req.headers.get('cf-ipcountry') ?? ''
    const supabaseAdmin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SERVICE_ROLE_KEY')!)
    const { error } = await supabaseAdmin.rpc('record_visit', {
      p_id: visit.id,
      p_ip: addressOf(req),
      p_seconds: visit.seconds,
      p_device: visit.device,
      p_language: visit.language,
      p_source: visit.source,
      p_country: /^[A-Z]{2}$/.test(country) && country !== 'XX' ? country : null,
      p_steps: visit.steps,
    })
    if (error) throw new Error(error.message)
    return done()
  } catch (error) {
    console.error('Visit error:', error instanceof Error ? error.message : error)
    return done(500)
  }
})
