import { useEffect, useState, useRef } from 'react'
import { supabase } from '../supabaseClient'

export default function BanRegistrationAlerts() {
  const dialog = useRef(null)
  const [role, setRole] = useState(null)
  const [reviews, setReviews] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(true)

  async function load() {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) { setRole(null); setReviews([]); return }
    const assignment = await supabase.from('ban_registration_roles').select('responsibility').eq('user_id', session.user.id).maybeSingle()
    if (assignment.error || !assignment.data) { setRole(null); return }
    const responsibility = assignment.data.responsibility
    setRole(responsibility)
    let query = supabase.from('ban_registration_reviews')
      .select('*, player:player_id(first_name,last_name), team:team_id(name)')
      .is('cancelled_at', null).is('discipline_approved_at', null).order('registered_at')
    if (responsibility === 'registration') query = query.is('registration_approved_at', null)
    const result = await query
    if (result.error) { setError('Outstanding-ban alerts could not be loaded. Please refresh before clearing registrations.'); return }
    setError(''); setReviews(result.data || [])
  }
  useEffect(() => {
    let active = true
    const refresh = () => { if (active) load() }
    refresh()
    const timer = setInterval(refresh, 30000)
    const { data: listener } = supabase.auth.onAuthStateChange(() => { setOpen(true); setTimeout(refresh, 0) })
    window.addEventListener('focus', refresh)
    window.addEventListener('ban-registration-changed', refresh)
    return () => { active = false; clearInterval(timer); listener.subscription.unsubscribe(); window.removeEventListener('focus', refresh); window.removeEventListener('ban-registration-changed', refresh) }
  }, [])

  useEffect(() => {
    if (open && reviews.length && dialog.current && !dialog.current.open) dialog.current.showModal()
    else if ((!open || !reviews.length) && dialog.current?.open) dialog.current.close()
  }, [open, reviews.length])

  async function approve(review) {
    if (busy) return
    setBusy(true); setError('')
    const result = await supabase.rpc('approve_ban_registration', { p_review_id: review.id, p_step: role })
    if (result.error) setError(result.error.message)
    else { await load(); window.dispatchEvent(new Event('ban-registration-approved')) }
    setBusy(false)
  }
  if (!role || (!reviews.length && !error)) return null
  return <aside aria-label="Outstanding bans" style={{ margin: '16px auto', padding: 18, maxWidth: 920, border: '2px solid #b47b00', borderRadius: 10, background: '#fff8e6', color: '#172b49' }}>
    <strong>Outstanding ban registration alerts ({reviews.length})</strong>{' '}
    <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Review later' : 'Review alerts'}</button>
    {error && <p role="alert">{error}</p>}
    <dialog ref={dialog} onCancel={() => setOpen(false)} onClose={() => setOpen(false)} aria-labelledby="ban-alert-title" style={{ maxWidth: 720, width: 'calc(100% - 48px)', maxHeight: '80vh', overflowY: 'auto', padding: 24, borderRadius: 12, border: '2px solid #b47b00' }}>
      <h2 id="ban-alert-title">Player registered with an outstanding ban</h2>
      <button type="button" onClick={() => setOpen(false)}>Review later</button>
      {error && <p role="alert">{error}</p>}
      <p>These alerts remain saved until approved. Registration approval does not clear a player to play.</p>
      {reviews.map(r => <section key={r.id} style={{ borderTop: '1px solid #cfb879', marginTop: 12, paddingTop: 12 }}>
        <h2 style={{ fontSize: 18 }}>{r.player?.first_name} {r.player?.last_name} has been registered with {r.team?.name}</h2>
        <p>Registered: {new Date(r.registered_at).toLocaleString('en-GB', { timeZone: 'Europe/London' })}</p>
        <ul>{r.ban_details.map((b, i) => <li key={i}>{b.reason}: {b.is_lifetime ? 'indefinite / lifetime ban remains in force' : b.available_from ? `unavailable until ${b.available_from}` : `${b.remaining} games outstanding`}</li>)}</ul>
        {role === 'discipline' && !r.registration_approved_at ? <p>Waiting for Craig / registration approval.</p>
          : <><p>{role === 'discipline' ? 'Confirm to resume the remaining match ban from the registration time. Fixtures during deregistration do not count. Date-based and lifetime bans remain in force.' : 'Acknowledge the outstanding ban and pass this registration to Liam.'}</p>
            <button type="button" disabled={busy} onClick={() => approve(r)}>{busy ? 'Saving…' : role === 'discipline' ? 'Approve and resume outstanding ban' : 'Approve registration and notify Liam'}</button></>}
      </section>)}
    </dialog>
  </aside>
}
