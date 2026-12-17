import { suspensionGamesServed } from '../utils/suspensionProgress.js'

export async function confirmOutstandingBan(client, player, confirm) {
  const result = await client.from('suspensions').select('*').eq('player_id', player.id).eq('status', 'active')
  if (result.error) throw new Error('Could not check outstanding bans. Please try again before registering this player.')
  if (!result.data?.length) return { allowed: true, warned: false }
  const fixtures = await client.from('fixtures').select('fixture_date, status, home_team_id, away_team_id').eq('status', 'played')
  if (fixtures.error) throw new Error('Could not check games served. Please try again before registering this player.')
  const now = new Date().toISOString()
  const bans = result.data.filter(s => s.is_lifetime || (s.available_from ? s.available_from >= now.slice(0, 10)
    : !s.games_banned || suspensionGamesServed(fixtures.data || [], s, now) < s.games_banned))
  if (!bans.length) return { allowed: true, warned: false }
  const details = bans.map(s => s.is_lifetime ? `${s.reason}: indefinite / lifetime ban`
    : s.available_from ? `${s.reason}: unavailable until ${s.available_from}`
      : `${s.reason}: ${Math.max(0, s.games_banned - suspensionGamesServed(fixtures.data || [], s, now))} games remaining`).join('\n')
  return { warned: true, allowed: confirm(`Please be aware: ${player.first_name} ${player.last_name} has an existing ban.\n\n${details}\n\nApprove registration and notify Liam? This does not make the player eligible to play. The unserved match ban will resume from registration, subject to Liam’s confirmation.`) }
}

export async function acknowledgeBanRegistration(client, playerId, teamId) {
  const result = await client.from('ban_registration_reviews').select('id').eq('player_id', playerId)
    .eq('team_id', teamId).is('cancelled_at', null).is('discipline_approved_at', null)
    .order('registered_at', { ascending: false }).limit(1).maybeSingle()
  if (result.error) throw new Error('Player registered, but the ban acknowledgement could not be saved. Please approve the saved registration alert.')
  if (result.data) {
    const approval = await client.rpc('approve_ban_registration', { p_review_id: result.data.id, p_step: 'registration' })
    if (approval.error) throw new Error('Player registered; the outstanding-ban alert still needs registration approval on your next login.')
  }
  window.dispatchEvent(new Event('ban-registration-changed'))
}
