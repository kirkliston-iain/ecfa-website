import { supabase } from '../supabaseClient'

const SESSION_KEY = 'ecfa-web-visit'

export function getVisitId() {
  const now = Date.now()
  try {
    const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null')
    if (saved?.id && now - saved.lastSeen < 30 * 60 * 1000) {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({ id: saved.id, lastSeen: now }))
      return saved.id
    }
    const id = crypto.randomUUID()
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ id, lastSeen: now }))
    return id
  } catch {
    return crypto.randomUUID()
  }
}

export function recordVisit(seconds = 0) {
  const sessionId = getVisitId()
  supabase.rpc('record_web_session', { p_session_id: sessionId, p_active_seconds: Math.max(0, Math.min(30, Math.floor(seconds))) })
    .then(() => {})
}

export function trackInteraction(action, item) {
  supabase.rpc('record_web_interaction', { p_action: action, p_item: item, p_visit_id: getVisitId() })
    .then(() => {})
}

export function trackPackOpen(item) {
  const visitId = getVisitId()
  const key = 'ecfa-pack-opens'
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || 'null')
    const opened = saved?.visitId === visitId && Array.isArray(saved.items) ? saved.items : []
    if (opened.includes(item)) return
    sessionStorage.setItem(key, JSON.stringify({ visitId, items: [...opened.slice(-199), item] }))
  } catch {
    // Storage may be disabled. Still count the open through the standard analytics RPC.
  }
  supabase.rpc('record_web_interaction', { p_action: 'view', p_item: item, p_visit_id: visitId })
    .then(() => {})
}
