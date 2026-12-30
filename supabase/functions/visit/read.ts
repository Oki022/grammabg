/** Keeps from a sent visit only what belongs to one. Anybody can send anything here. */
const ACTIONS = ['text', 'document', 'letter', 'copy', 'download', 'limit', 'failed', 'register', 'checkout', 'message', 'ready-rent', 'ready-document', 'ready-bill', 'ready-job']
const MAX_STEPS = 60
const DAY = 86_400

const seconds = (value: unknown) => (Number.isFinite(value) ? Math.min(DAY, Math.max(0, Math.round(value as number))) : 0)
const match = (value: unknown, pattern: RegExp) => (typeof value === 'string' && pattern.test(value) ? value : null)

export const readVisit = (body: string) => {
  let sent: Record<string, unknown>
  try {
    sent = JSON.parse(body)
  } catch {
    return null
  }
  const id = match(sent?.id, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
  if (!id || !Array.isArray(sent.steps)) return null
  const steps = sent.steps.slice(0, MAX_STEPS).flatMap((step) => {
    const what = match(step?.what, /^\/[a-z0-9/-]{0,80}$/) ?? (ACTIONS.includes(step?.what) ? (step.what as string) : null)
    return what ? [{ at: seconds(step.at), what }] : []
  })
  return {
    id,
    seconds: seconds(sent.seconds),
    device: match(sent.device, /^(phone|computer)$/),
    language: match(sent.language, /^[a-z]{2}$/),
    source: match(sent.source, /^[a-z0-9.-]{1,80}$/),
    steps,
  }
}
