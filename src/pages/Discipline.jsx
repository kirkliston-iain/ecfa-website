import { servedFixtures, hasRecordedDecision, suspensionGamesServed, suspensionServedFixtures } from '../utils/suspensionProgress'
import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import PlayerDisciplineRow from '../components/PlayerDisciplineRow'
import DisciplineCardHistory from '../components/DisciplineCardHistory'
import DisciplineDetailLink from '../components/DisciplineDetailLink'

const YELLOW_POINTS = 2
const RED_POINTS = 4

const THRESHOLDS = [
  { points: 10, games: 1, ban: '1-match suspension' },
  { points: 18, games: 3, ban: '3-match suspension' },
  { points: 24, games: 5, ban: '5-match suspension' },
  { points: 28, games: 7, ban: '7-match suspension' },
  { points: 30, games: 10, ban: '10-match suspension' },
]

const SERIOUS_OFFENCE_RULES = {
  opponent_abuse: { label: 'Abusive language (opponent)', tiers: ['3-match ban'] },
  official_abuse: { label: 'Abusive language (official)', tiers: ['5-match ban', '1-year ban (review required)'] },
  discriminatory: { label: 'Discriminatory language', tiers: ['3-match ban', '1-year ban (review required)'] },
  violent_conduct: { label: 'Violent conduct', tiers: ['Minimum 12-month ban (review required)', 'Lifetime ban'] },
}

function banForPoints(points) {
  let result = null
  for (const t of THRESHOLDS) {
    if (points >= t.points) result = t
  }
  return result
}

export default function Discipline() {
  const { kind, id } = useParams()
  const location = useLocation()
  const [loading, setLoading] = useState(true)
  const [isAdmin, setIsAdmin] = useState(false)
  const [playerRows, setPlayerRows] = useState([])
  const [teamRows, setTeamRows] = useState([])
  const [teamCardRows, setTeamCardRows] = useState([])
  const [seriousRows, setSeriousRows] = useState([])
  const [regularRedRows, setRegularRedRows] = useState([])
  const [playedFixtures, setPlayedFixtures] = useState([])
  const [bansLoading, setBansLoading] = useState(true)

  const [suspensions, setSuspensions] = useState([])
  const [teams, setTeams] = useState([])
  const [teamFilter, setTeamFilter] = useState(location.state?.disciplineReturn?.teamFilter || '')
  const [squadByTeam, setSquadByTeam] = useState({})
  const [savingSuspension, setSavingSuspension] = useState(null)
  const [teamOverrides, setTeamOverrides] = useState({})
  const [editingTeamOverride, setEditingTeamOverride] = useState(null)
  const [editTeamOverrideValue, setEditTeamOverrideValue] = useState('')
  const [editingSuspensionTeam, setEditingSuspensionTeam] = useState(null)
  const [editSuspensionTeamValue, setEditSuspensionTeamValue] = useState('')
  const [editingSuspensionBan, setEditingSuspensionBan] = useState(null)
  const [editSuspensionBan, setEditSuspensionBan] = useState({ banType: 'games', gamesBanned: 1, availableFrom: '' })
  const [playerPoints, setPlayerPoints] = useState([])
  const [editingPlayerPoint, setEditingPlayerPoint] = useState(null)
  const [editPlayerPointValue, setEditPlayerPointValue] = useState('')
  const [newPlayerPoint, setNewPlayerPoint] = useState({ teamId: '', playerName: '', points: '' })
  const [newOverrideTeamId, setNewOverrideTeamId] = useState('')
  const [newOverridePoints, setNewOverridePoints] = useState('')

  const [form, setForm] = useState({
    teamId: '',
    playerId: '',
    noTeam: false,
    firstName: '',
    lastName: '',
    reason: '',
    banType: 'games',
    gamesBanned: 1,
    availableFrom: '',
    notes: '',
  })

  const [pointForm, setPointForm] = useState({ teamId: '', playerId: '', points: '', reason: '' })

  useEffect(() => {
    Promise.allSettled([
      loadPointsOverview(),
      loadSuspensions(),
      loadPlayedFixtures(),
      loadTeamOverrides(),
      loadPlayerPoints(),
      checkAdmin(),
      supabase.from('teams').select('id, name').order('name').then(({ data }) => setTeams(data || [])),
    ]).then((results) => {
      for (const result of results) {
        if (result.status === 'rejected') console.error('Could not load discipline data', result.reason)
      }
      setBansLoading(false)
      setLoading(false)
    })
  }, [])

  async function loadTeamOverrides() {
    const { data } = await supabase.from('team_points_override').select('team_id, points')
    const map = {}
    for (const row of data || []) map[row.team_id] = row.points
    setTeamOverrides(map)
  }

  async function saveTeamOverride(teamId) {
    const points = Number(editTeamOverrideValue)
    if (Number.isNaN(points)) return
    await supabase.from('team_points_override').upsert({ team_id: teamId, points })
    setEditingTeamOverride(null)
    loadTeamOverrides()
  }

  async function clearTeamOverride(teamId) {
    await supabase.from('team_points_override').delete().eq('team_id', teamId)
    loadTeamOverrides()
  }

  async function saveNewTeamOverride() {
    if (!newOverrideTeamId || newOverridePoints === '') return
    await supabase
      .from('team_points_override')
      .upsert({ team_id: newOverrideTeamId, points: Number(newOverridePoints) })
    setNewOverrideTeamId('')
    setNewOverridePoints('')
    loadTeamOverrides()
  }

  async function loadPlayerPoints() {
    const { data } = await supabase
      .from('player_discipline_points')
      .select('id, team_id, team_name_raw, player_name, points, team:team_id(id, name)')
      .eq('season', '2026/27')
      .order('points', { ascending: false })
    setPlayerPoints(data || [])
  }

  async function savePlayerPoint(id) {
    const points = Number(editPlayerPointValue)
    if (Number.isNaN(points)) return
    await supabase.from('player_discipline_points').update({ points }).eq('id', id)
    setEditingPlayerPoint(null)
    loadPlayerPoints()
  }

  async function removePlayerPoint(id) {
    await supabase.from('player_discipline_points').delete().eq('id', id)
    loadPlayerPoints()
  }

  async function addPlayerPoint() {
    if (!newPlayerPoint.teamId || !newPlayerPoint.playerName.trim() || newPlayerPoint.points === '') return
    const team = teams.find((t) => t.id === newPlayerPoint.teamId)
    await supabase.from('player_discipline_points').insert({
      team_id: newPlayerPoint.teamId,
      team_name_raw: team?.name || '',
      player_name: newPlayerPoint.playerName.trim(),
      points: Number(newPlayerPoint.points),
      season: '2026/27',
    })
    setNewPlayerPoint({ teamId: '', playerName: '', points: '' })
    loadPlayerPoints()
  }

  async function checkAdmin() {
    const { data: adminRow } = await supabase.from('admin_profiles').select('id').maybeSingle()
    setIsAdmin(!!adminRow)
  }

  async function loadPointsOverview() {
    const [playerTotalsResult, teamTotalsResult, cardsResult] = await Promise.all([
      supabase
        .from('discipline_player_totals')
        .select('player_id, first_name, last_name, team_id, team_name, points, threshold_start_date')
        .order('points', { ascending: false }),
      supabase
        .from('discipline_team_totals')
        .select('team_id, team_name, points, yellow_count, red_count')
        .order('points', { ascending: false }),
      supabase
        .from('discipline_records')
        .select('fixture_id, player_id, team_id, card_type, card_count, serious_offence'),
    ])
    if (playerTotalsResult.error) throw playerTotalsResult.error
    if (teamTotalsResult.error) throw teamTotalsResult.error

    const playerList = (playerTotalsResult.data || []).map((row) => ({
      player: { id: row.player_id, first_name: row.first_name, last_name: row.last_name },
      team: { id: row.team_id, name: row.team_name || 'No team' },
      points: Number(row.points || 0),
      ban: banForPoints(Number(row.points || 0)),
      thresholdStartDate: row.threshold_start_date,
    }))
    const teamList = (teamTotalsResult.data || []).map((row) => ({
      team: { id: row.team_id, name: row.team_name },
      points: Number(row.points || 0),
    }))
    setPlayerRows(playerList)
    setTeamRows(teamList)
    setTeamCardRows((teamTotalsResult.data || []).map((row) => ({
      team: { id: row.team_id, name: row.team_name },
      yellow: Number(row.yellow_count || 0),
      red: Number(row.red_count || 0),
    })))

    // Automatic card bans use the card-level records, but a failure here must
    // never hide the independently calculated points totals above.
    if (cardsResult.error) {
      console.error('Could not load card records for bans', cardsResult.error)
      setSeriousRows([])
      setRegularRedRows([])
      return
    }

    const cardRows = cardsResult.data || []
    const fixtureIds = Array.from(new Set(cardRows.filter((r) => r.fixture_id).map((r) => r.fixture_id)))
    const playerIds = Array.from(new Set(cardRows.filter((r) => r.player_id).map((r) => r.player_id)))
    const teamIds = Array.from(new Set(cardRows.filter((r) => r.team_id).map((r) => r.team_id)))

    const [fixtureResult, playerResult, teamResult] = await Promise.all([
      fixtureIds.length
        ? supabase.from('fixtures').select('id, fixture_date').in('id', fixtureIds)
        : Promise.resolve({ data: [], error: null }),
      playerIds.length
        ? supabase.from('players').select('id, first_name, last_name').in('id', playerIds)
        : Promise.resolve({ data: [], error: null }),
      teamIds.length
        ? supabase.from('teams').select('id, name').in('id', teamIds)
        : Promise.resolve({ data: [], error: null }),
    ])
    if (fixtureResult.error) throw fixtureResult.error
    if (playerResult.error) throw playerResult.error
    if (teamResult.error) throw teamResult.error

    const playersById = new Map((playerResult.data || []).map((player) => [player.id, player]))
    const teamsById = new Map((teamResult.data || []).map((team) => [team.id, team]))
    const rows = cardRows
      .map((row) => ({
        ...row,
        player: playersById.get(row.player_id),
        team: teamsById.get(row.team_id),
      }))
      .filter((row) => row.player && row.team)

    const fixtureDates = {}
    for (const fixture of fixtureResult.data || []) fixtureDates[fixture.id] = fixture.fixture_date

    const byPlayerFixture = new Map()
    for (const r of rows) {
      const key = `${r.player.id}::${r.fixture_id}`
      if (!byPlayerFixture.has(key)) {
        byPlayerFixture.set(key, {
          player: r.player,
          team: r.team,
          fixtureDate: fixtureDates[r.fixture_id] || null,
          yellow: 0,
          red: 0,
        })
      }
      const entry = byPlayerFixture.get(key)
      if (r.card_type === 'red') entry.red += r.card_count
      else entry.yellow += r.card_count
    }

    const seriousFixtures = new Set(rows.filter((row) => row.serious_offence).map((row) => `${row.player_id}::${row.fixture_id}`))
    setRegularRedRows(Array.from(byPlayerFixture.entries())
      .filter(([key, row]) => row.red > 0 && row.fixtureDate && !seriousFixtures.has(key))
      .map(([key, row]) => ({ ...row, key, startDate: row.fixtureDate })))

    const seriousCounts = new Map()
    for (const r of rows) {
      if (!r.serious_offence) continue
      const key = `${r.player.id}::${r.serious_offence}`
      if (!seriousCounts.has(key)) {
        seriousCounts.set(key, { player: r.player, team: r.team, type: r.serious_offence, count: 0, offenceDates: [] })
      }
      const entry = seriousCounts.get(key)
      entry.count += 1
      if (fixtureDates[r.fixture_id]) entry.offenceDates.push(fixtureDates[r.fixture_id])
    }

    const seriousList = Array.from(seriousCounts.values())
      .map((row) => {
        const rule = SERIOUS_OFFENCE_RULES[row.type]
        if (!rule) return null
        const tierIndex = Math.min(row.count, rule.tiers.length) - 1
        const ban = rule.tiers[tierIndex]
        const matchBan = ban.match(/(\d+)-match/)
        const sortedOffenceDates = [...row.offenceDates].sort()
        const startDate = sortedOffenceDates[sortedOffenceDates.length - 1] || null
        let availableFrom = null
        if (startDate && (ban.includes('1-year') || ban.includes('12-month'))) {
          const date = new Date(`${startDate}T00:00:00`)
          date.setFullYear(date.getFullYear() + 1)
          availableFrom = date.toISOString().slice(0, 10)
        }
        return {
          ...row,
          label: rule.label,
          ban,
          offenceNumber: row.count,
          startDate,
          gamesBanned: matchBan ? Number(matchBan[1]) : null,
          availableFrom,
          isLifetime: ban === 'Lifetime ban',
        }
      })
      .filter(Boolean)
      .sort((a, b) => b.count - a.count)

    setSeriousRows(seriousList)
  }

  useEffect(() => {
    const refresh = () => loadSuspensions()
    window.addEventListener('ban-registration-approved', refresh)
    return () => window.removeEventListener('ban-registration-approved', refresh)
  }, [])

  async function loadSuspensions() {
    const { data } = await supabase
      .from('suspensions')
      .select('id, reason, games_banned, is_lifetime, games_served, status, notes, available_from, start_date, created_at, paused_at, resume_from, served_before_pause, player:player_id(id, first_name, last_name), team:team_id(id, name)')
      .order('created_at', { ascending: false })
    setSuspensions(data || [])
  }

  async function loadPlayedFixtures() {
    const { data } = await supabase
      .from('fixtures')
      .select('id, fixture_date, status, home_team_id, away_team_id, home_team:home_team_id(name), away_team:away_team_id(name)')
      .eq('status', 'played')
      .order('fixture_date')
    setPlayedFixtures(data || [])
  }

  function gamesPlayedSince(teamId, startDate) {
    return servedFixtures(playedFixtures, teamId, startDate, new Date().toISOString()).length
  }

  async function loadSquad(teamId) {
    if (squadByTeam[teamId]) return
    const { data } = await supabase
      .from('players')
      .select('id, first_name, last_name')
      .eq('team_id', teamId)
      .order('last_name')
    setSquadByTeam((prev) => ({ ...prev, [teamId]: data || [] }))
  }

  async function addPointAdjustment() {
    if (!pointForm.playerId || !pointForm.points) return
    await supabase.from('point_adjustments').insert({
      player_id: pointForm.playerId,
      team_id: pointForm.teamId,
      points: Number(pointForm.points),
      reason: pointForm.reason.trim() || null,
    })
    setPointForm({ teamId: '', playerId: '', points: '', reason: '' })
    loadPointsOverview()
  }

  async function addSuspension() {
    if (!form.reason.trim()) return

    let playerId = form.playerId
    let teamId = form.teamId || null

    if (form.noTeam) {
      if (!form.firstName.trim() || !form.lastName.trim()) return
      let { data: existing } = await supabase
        .from('players')
        .select('id')
        .eq('first_name', form.firstName.trim())
        .eq('last_name', form.lastName.trim())
        .maybeSingle()

      if (existing) {
        playerId = existing.id
      } else {
        const { data: created, error } = await supabase
          .from('players')
          .insert({ first_name: form.firstName.trim(), last_name: form.lastName.trim() })
          .select('id')
          .single()
        if (error) return
        playerId = created.id
      }
      teamId = null
    }

    if (!playerId) return

    await supabase.from('suspensions').insert({
      player_id: playerId,
      team_id: teamId,
      reason: form.reason.trim(),
      games_banned: form.banType === 'games' ? Number(form.gamesBanned) : null,
      is_lifetime: form.banType === 'indefinite',
      available_from: form.banType === 'date' ? form.availableFrom || null : null,
      notes: form.notes.trim() || null,
    })
    setForm({
      teamId: '',
      playerId: '',
      noTeam: false,
      firstName: '',
      lastName: '',
      reason: '',
      banType: 'games',
      gamesBanned: 1,
      availableFrom: '',
      notes: '',
    })
    loadSuspensions()
  }

  async function markServed(suspension, delta) {
    setSavingSuspension(suspension.id)
    const newServed = Math.max(0, suspension.games_served + delta)
    const isNowServed = !suspension.is_lifetime && suspension.games_banned && newServed >= suspension.games_banned
    await supabase
      .from('suspensions')
      .update({ games_served: newServed, status: isNowServed ? 'served' : 'active' })
      .eq('id', suspension.id)
    setSavingSuspension(null)
    loadSuspensions()
  }

  async function markFullyServed(suspension) {
    setSavingSuspension(suspension.id)
    await supabase.from('suspensions').update({ status: 'served' }).eq('id', suspension.id)
    setSavingSuspension(null)
    loadSuspensions()
  }

  async function updateSuspensionTeam(suspensionId, newTeamId) {
    await supabase
      .from('suspensions')
      .update({ team_id: newTeamId || null })
      .eq('id', suspensionId)
    setEditingSuspensionTeam(null)
    loadSuspensions()
  }

  function startEditingSuspensionBan(suspension) {
    setEditingSuspensionBan(suspension.id)
    setEditSuspensionBan({
      banType: suspension.is_lifetime ? 'indefinite' : suspension.available_from ? 'date' : 'games',
      gamesBanned: suspension.games_banned || 1,
      availableFrom: suspension.available_from || '',
    })
  }

  async function updateSuspensionBan(suspensionId) {
    if (editSuspensionBan.banType === 'games' && Number(editSuspensionBan.gamesBanned) < 1) return
    if (editSuspensionBan.banType === 'date' && !editSuspensionBan.availableFrom) return

    setSavingSuspension(suspensionId)
    const { error } = await supabase
      .from('suspensions')
      .update({
        games_banned: editSuspensionBan.banType === 'games' ? Number(editSuspensionBan.gamesBanned) : null,
        is_lifetime: editSuspensionBan.banType === 'indefinite',
        available_from: editSuspensionBan.banType === 'date' ? editSuspensionBan.availableFrom : null,
        status: 'active',
      })
      .eq('id', suspensionId)
    setSavingSuspension(null)

    if (!error) {
      setEditingSuspensionBan(null)
      loadSuspensions()
    }
  }

  async function removeSuspension(id) {
    await supabase.from('suspensions').delete().eq('id', id)
    loadSuspensions()
  }

  const displayTeamRows = [...teamRows].sort((a, b) => b.points - a.points)

  const manualSuspensions = suspensions.map((s) => ({
    ...s,
    automaticGamesServed: suspensionGamesServed(playedFixtures, s, new Date().toISOString()),
  }))
  const hasDecision = (playerId, offenceDate) => hasRecordedDecision(suspensions, playerId, offenceDate)

  const automaticSeriousSuspensions = seriousRows
    .filter((row) => {
      const served = gamesPlayedSince(row.team?.id, row.startDate)
      const dateBanActive = row.availableFrom && new Date(`${row.availableFrom}T23:59:59`) >= new Date()
      return (
        !hasDecision(row.player?.id, row.startDate) &&
        (row.isLifetime || dateBanActive || (row.gamesBanned && served < row.gamesBanned))
      )
    })
    .map((row) => ({
      id: `serious-${row.player.id}-${row.type}`,
      player: row.player,
      team: row.team,
      reason: row.label,
      start_date: row.startDate,
      games_banned: row.gamesBanned,
      is_lifetime: row.isLifetime,
      available_from: row.availableFrom,
      automaticGamesServed: gamesPlayedSince(row.team?.id, row.startDate),
      isAutomatic: true,
    }))

  const automaticRedSuspensions = regularRedRows
    .filter((row) => !hasDecision(row.player.id, row.startDate) && gamesPlayedSince(row.team?.id, row.startDate) < 1)
    .map((row) => ({
      id: `red-${row.key}`,
      player: row.player,
      team: row.team,
      reason: 'Red card',
      start_date: row.startDate,
      games_banned: 1,
      is_lifetime: false,
      automaticGamesServed: gamesPlayedSince(row.team?.id, row.startDate),
      isAutomatic: true,
    }))

  const automaticThresholdSuspensions = playerRows
    .filter((row) => {
      if (!row.ban || !row.thresholdStartDate || hasDecision(row.player?.id, row.thresholdStartDate)) return false
      return gamesPlayedSince(row.team?.id, row.thresholdStartDate) < row.ban.games
    })
    .map((row) => ({
      id: `threshold-${row.player.id}-${row.ban.points}`,
      player: row.player,
      team: row.team,
      reason: `Points threshold — ${row.ban.points} points`,
      start_date: row.thresholdStartDate,
      games_banned: row.ban.games,
      is_lifetime: false,
      available_from: null,
      automaticGamesServed: gamesPlayedSince(row.team?.id, row.thresholdStartDate),
      isAutomatic: true,
    }))

  const activeSuspensions = [...manualSuspensions, ...automaticSeriousSuspensions, ...automaticRedSuspensions, ...automaticThresholdSuspensions]
    .filter((s) => {
      if (s.status && s.status !== 'active') return false
      if (s.is_lifetime) return true
      if (s.available_from) return new Date(`${s.available_from}T23:59:59`) >= new Date()
      return !s.games_banned || s.automaticGamesServed < s.games_banned
    })
    .filter((s) => !teamFilter || s.team?.id === teamFilter)
    .sort((a, b) => {
      if (!!a.isAutomatic !== !!b.isAutomatic) return a.isAutomatic ? -1 : 1
      const aName = `${a.player?.last_name || ''} ${a.player?.first_name || ''}`
      const bName = `${b.player?.last_name || ''} ${b.player?.first_name || ''}`
      return aName.localeCompare(bName)
    })
  const filteredPlayerRows = playerRows.filter((row) => !teamFilter || row.team.id === teamFilter)

  const completedSeriousBans = seriousRows
    .filter((row) => {
      const served = gamesPlayedSince(row.team?.id, row.startDate)
      const dateBanFinished = row.availableFrom && new Date(`${row.availableFrom}T23:59:59`) < new Date()
      return dateBanFinished || (row.gamesBanned && served >= row.gamesBanned)
    })
    .map((row) => ({
      id: `history-serious-${row.player.id}-${row.type}`,
      player: row.player,
      team: row.team,
      reason: row.label,
      summary: row.gamesBanned
        ? `${row.gamesBanned}-match ban — served`
        : `Ban ended ${new Date(`${row.availableFrom}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`,
      completedOn: row.availableFrom || row.startDate,
    }))

  const completedManualBans = manualSuspensions
    .filter((s) => {
      const reason = String(s.reason || '')
      const isThresholdBan = /points?|threshold/i.test(reason)
      const isSerious = /abusive|discriminatory|violent|serious/i.test(reason)
      const isFinished =
        s.status === 'served' ||
        (!s.is_lifetime && s.available_from && new Date(`${s.available_from}T23:59:59`) < new Date()) ||
        (!s.is_lifetime && !s.available_from && s.games_banned && s.automaticGamesServed >= s.games_banned)
      return isFinished && !isThresholdBan && (isSerious || Number(s.games_banned || 0) >= 3)
    })
    .map((s) => ({
      id: `history-manual-${s.id}`,
      player: s.player,
      team: s.team,
      reason: s.reason,
      summary: s.games_banned
        ? `${s.games_banned}-match ban — served`
        : s.available_from
          ? `Ban ended ${new Date(`${s.available_from}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`
          : 'Ban served',
      completedOn: s.available_from || s.created_at,
    }))

  const banHistory = [...completedSeriousBans, ...completedManualBans]
    .filter((s) => !teamFilter || s.team?.id === teamFilter)
    .sort((a, b) => new Date(b.completedOn || 0) - new Date(a.completedOn || 0))


  useEffect(() => {
    if (kind || loading || !location.state?.disciplineReturn) return
    setTeamFilter(location.state.disciplineReturn.teamFilter || '')
    const frame = requestAnimationFrame(() => window.scrollTo({ top: location.state.disciplineReturn.scrollY || 0, behavior: 'instant' }))
    return () => cancelAnimationFrame(frame)
  }, [kind, loading, location.key])

  if (loading || (kind === 'bans' && bansLoading)) {
    return (
      <div className="container" style={{ padding: '32px 20px' }}>
        <p style={{ color: 'var(--muted)' }}>Loading…</p>
      </div>
    )
  }

  if (kind) {
    const playerRow = kind === 'players' ? playerRows.find((row) => row.player.id === id) : null
    const teamRow = ['cards', 'points'].includes(kind) ? teamRows.find((row) => row.team.id === id) : null
    const cards = teamCardRows.find((row) => row.team.id === id)
    const s = kind === 'bans' ? [...manualSuspensions, ...automaticSeriousSuspensions, ...automaticRedSuspensions, ...automaticThresholdSuspensions].find((ban) => ban.id === id) : null
    const team = teamRow?.team || (kind === 'cards' ? teams.find((team) => team.id === id) : null)
    const title = playerRow ? `${playerRow.player.first_name} ${playerRow.player.last_name}` : s ? `${s.player.first_name} ${s.player.last_name} — ban details` : team?.name
    return (
      <div className="container" style={{ padding: '24px 20px 48px', maxWidth: 580 }}>
        <Link className="discipline-back-link" to="/discipline" state={{ disciplineReturn: location.state?.disciplineReturn || { teamFilter: '', scrollY: 0 } }}>← Back to discipline overview</Link>
        <h1 style={{ fontSize: 24, marginBottom: 8 }}>{title || 'Discipline record unavailable'}</h1>
        <p className="discipline-history-meta">Private — available to signed-in managers and administrators.</p>
        {playerRow ? (
          <section className="discipline-card-history discipline-detail-history" aria-label={`Card history for ${title}`}>
            <h2>When did I get cards?</h2>
            <p>{playerRow.team?.name || 'No team'} · {playerRow.points} points</p>
            <DisciplineCardHistory playerId={playerRow.player.id} />
          </section>
        ) : team ? (
          <section className="discipline-card-history discipline-detail-history" aria-label={`Discipline history for ${team.name}`}>
            <h2>{kind === 'points' ? 'Points breakdown' : 'Recorded cards'}</h2>
            <p>{cards?.yellow || 0} yellows · {cards?.red || 0} reds · {(cards?.yellow || 0) + (cards?.red || 0)} cards · {teamRow?.points || 0} points</p>
            <DisciplineCardHistory teamId={team.id} />
          </section>
        ) : s ? (
                    <section id={`ban-details-${s.id}`} className="discipline-card-history discipline-detail-history" aria-label={`Ban details for ${s.player.first_name} ${s.player.last_name}`}>
                      <h3>{s.player.first_name} {s.player.last_name} — ban record</h3>
                      <p>{s.reason}</p>
                      <p><strong>{s.is_lifetime ? 'Indefinite / lifetime' : s.available_from ? `Available ${new Date(`${s.available_from}T12:00:00`).toLocaleDateString('en-GB')}` : `${s.automaticGamesServed} of ${s.games_banned} games served — ${Math.max(0, s.games_banned - s.automaticGamesServed)} remaining`}</strong></p>
                      <p>{s.start_date ? `Ban began: ${new Date(`${String(s.start_date).slice(0, 10)}T12:00:00`).toLocaleDateString('en-GB')}` : 'Ban start date not recorded.'}</p>
                      {!s.isAutomatic && <p className="discipline-history-meta">Manually added ban. No originating match is linked to this ban record.</p>}
                      {s.paused_at && <p><strong>Paused: awaiting re-registration / disciplinary confirmation. Games while deregistered do not count.</strong></p>}
                      {s.resume_from && <p>Resumed from registration: {new Date(s.resume_from).toLocaleString('en-GB')}. Previously served: {s.served_before_pause}.</p>}
                      {s.notes && <p>{s.notes}</p>}
                      <h3>Games counted as served</h3>
                      {!s.team?.id || !(s.start_date || s.created_at) ? (
                        <p>No dated team fixture breakdown is available. Recorded games served: {s.automaticGamesServed}.</p>
                      ) : (
                        <>
                          <p className="discipline-history-meta">{s.paused_at ? 'No additional fixtures count while the ban is paused.' : s.resume_from ? `Played fixtures since registration, plus ${s.served_before_pause} games served before departure.` : `Played team fixtures after ${String(s.start_date || s.created_at).slice(0, 10)}.`}</p>
                          <ul>
                            {suspensionServedFixtures(playedFixtures, s, new Date().toISOString()).map((fixture) => (
                              <li key={fixture.id}><Link to={`/fixtures/${fixture.id}`}>{new Date(fixture.fixture_date).toLocaleDateString('en-GB')} · {fixture.home_team?.name || 'Home team'} v {fixture.away_team?.name || 'Away team'} →</Link></li>
                            ))}
                          </ul>
                          {s.automaticGamesServed === 0 && <p>No games counted as served yet.</p>}
                        </>
                      )}
                      <h3>Player’s recorded cards</h3>
                      <DisciplineCardHistory playerId={s.player.id} />
                    </section>
        ) : <p>This record is no longer available. Return to the overview to choose a current entry.</p>}
      </div>
    )
  }

  return (
    <div className="container" style={{ padding: '32px 20px 48px', maxWidth: 480 }}>
      <h1 style={{ fontSize: 24, marginBottom: 4 }}>Discipline Overview</h1>
      <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 20 }}>
        Private — not shown on the public site.
      </p>

      {isAdmin && (
        <Link
          to="/discipline/weekly"
          style={{
            display: 'block',
            padding: '12px 14px',
            marginBottom: 22,
            borderRadius: 7,
            background: 'var(--ink)',
            color: '#fff',
            textAlign: 'center',
            fontSize: 14,
            fontWeight: 800,
          }}
        >
          Generate weekly discipline report
        </Link>
      )}

      <h2 style={{ fontSize: 15, textTransform: 'uppercase', letterSpacing: 0.4, color: 'var(--brass)', marginBottom: 6 }}>
        Cards League Table
      </h2>
      <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 12 }}>
        Current-season team totals. Managers can view this table; figures update when admins change recorded cards.
        {' '}Tap a team to see the players and matches behind its cards.
      </p>
      <div style={{ overflowX: 'auto', marginBottom: 28 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr>
              <th style={tableHeaderStyle}>Team</th>
              <th style={{ ...tableHeaderStyle, textAlign: 'center' }}>Yellow</th>
              <th style={{ ...tableHeaderStyle, textAlign: 'center' }}>Red</th>
              <th style={{ ...tableHeaderStyle, textAlign: 'center' }}>Total</th>
            </tr>
          </thead>
          <tbody>
            {teams
              .map((team) => {
                const cards = teamCardRows.find((row) => row.team.id === team.id)
                const yellow = cards?.yellow || 0
                const red = cards?.red || 0
                return { team, yellow, red, total: yellow + red }
              })
              .sort((a, b) => b.total - a.total || b.red - a.red || a.team.name.localeCompare(b.team.name))
              .map((row, index) => (
                <tr key={row.team.id}>
                  <td style={{ ...tableCellStyle, fontWeight: 600 }}>
                    <DisciplineDetailLink className="discipline-player-toggle" to={`/discipline/cards/${row.team.id}`} teamFilter={teamFilter}>
                      {index + 1}. {row.team.name} <span aria-hidden="true">→</span>
                    </DisciplineDetailLink>
                  </td>
                  <td style={{ ...tableCellStyle, textAlign: 'center' }}>{row.yellow}</td>
                  <td style={{ ...tableCellStyle, textAlign: 'center' }}>{row.red}</td>
                  <td style={{ ...tableCellStyle, textAlign: 'center', fontWeight: 800 }}>{row.total}</td>
                </tr>

              ))}
          </tbody>
        </table>
      </div>

      <select
        value={teamFilter}
        onChange={(e) => setTeamFilter(e.target.value)}
        style={{ ...fullSelectStyle, marginBottom: 28 }}
      >
        <option value="">All teams</option>
        {teams.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>

      <h2 style={{ fontSize: 15, textTransform: 'uppercase', letterSpacing: 0.4, color: 'var(--brass)', marginBottom: 12 }}>
        Current Bans
      </h2>
      <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 14 }}>
        Includes red-card, serious-offence and manually added bans. Games served are counted automatically
        from the team's played fixtures after the ban began.
        {' '}Tap a player for the ban record, card history and games counted as served.
      </p>

      {activeSuspensions.length === 0 ? (
        <p style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 24 }}>No active bans right now.</p>
      ) : (
        <div style={{ overflowX: 'auto', marginBottom: 28 }}>
          <table style={{ width: '100%', minWidth: 760, borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr>
                <th style={tableHeaderStyle}>Player</th>
                <th style={tableHeaderStyle}>Team</th>
                <th style={tableHeaderStyle}>Reason</th>
                <th style={tableHeaderStyle}>Ban status</th>
                <th style={tableHeaderStyle}>Notes</th>
                {isAdmin && <th style={tableHeaderStyle}>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {activeSuspensions.map((s) => (
                <tr key={s.id}>
                  <td style={{ ...tableCellStyle, fontWeight: 700, whiteSpace: 'nowrap' }}>
                    <DisciplineDetailLink className="discipline-player-toggle" to={`/discipline/bans/${encodeURIComponent(s.id)}`} teamFilter={teamFilter}>
                      {s.player.first_name} {s.player.last_name} <span aria-hidden="true">→</span>
                    </DisciplineDetailLink>
                  </td>
                  <td style={{ ...tableCellStyle, minWidth: 150 }}>
                    {editingSuspensionTeam === s.id ? (
                      <div style={{ display: 'flex', gap: 6 }}>
                        <select
                          value={editSuspensionTeamValue}
                          onChange={(e) => setEditSuspensionTeamValue(e.target.value)}
                          style={{ ...fullSelectStyle, minWidth: 135, padding: '6px 8px' }}
                        >
                          <option value="">No team</option>
                          {teams.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                        <button
                          onClick={() => updateSuspensionTeam(s.id, editSuspensionTeamValue)}
                          style={smallButtonStyle}
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <span>
                        {s.team?.name || 'No team'}
                        {isAdmin && !s.isAutomatic && (
                          <button
                            onClick={() => {
                              setEditingSuspensionTeam(s.id)
                              setEditSuspensionTeamValue(s.team?.id || '')
                            }}
                            style={{ ...smallOutlineStyle, padding: '3px 7px', fontSize: 11, marginLeft: 6 }}
                          >
                            Change
                          </button>
                        )}
                      </span>
                    )}
                  </td>
                  <td style={tableCellStyle}>{s.reason}</td>
                  <td style={{ ...tableCellStyle, color: '#B3261E', fontWeight: 700, minWidth: 170 }}>
                    {editingSuspensionBan === s.id ? (
                      <div style={{ display: 'grid', gap: 6, minWidth: 190 }}>
                        <select
                          value={editSuspensionBan.banType}
                          onChange={(e) => setEditSuspensionBan((prev) => ({ ...prev, banType: e.target.value }))}
                          style={{ ...fullSelectStyle, padding: '6px 8px' }}
                        >
                          <option value="games">Fixed number of games</option>
                          <option value="date">Until a date</option>
                          <option value="indefinite">Indefinite / lifetime</option>
                        </select>
                        {editSuspensionBan.banType === 'games' && (
                          <input
                            type="number"
                            min="1"
                            value={editSuspensionBan.gamesBanned}
                            onChange={(e) => setEditSuspensionBan((prev) => ({ ...prev, gamesBanned: e.target.value }))}
                            style={{ ...fullSelectStyle, padding: '6px 8px' }}
                          />
                        )}
                        {editSuspensionBan.banType === 'date' && (
                          <input
                            type="date"
                            value={editSuspensionBan.availableFrom}
                            onChange={(e) => setEditSuspensionBan((prev) => ({ ...prev, availableFrom: e.target.value }))}
                            style={{ ...fullSelectStyle, padding: '6px 8px' }}
                          />
                        )}
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button onClick={() => updateSuspensionBan(s.id)} disabled={savingSuspension === s.id} style={smallButtonStyle}>
                            Save
                          </button>
                          <button onClick={() => setEditingSuspensionBan(null)} style={smallOutlineStyle}>
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <span>
                        {s.paused_at && <strong>Paused — </strong>}
                        {s.is_lifetime
                          ? 'Indefinite / lifetime'
                          : s.available_from
                            ? `Available ${new Date(s.available_from + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`
                            : `${s.automaticGamesServed} of ${s.games_banned} served — ${Math.max(0, s.games_banned - s.automaticGamesServed)} remaining`}
                        {isAdmin && !s.isAutomatic && (
                          <button
                            onClick={() => startEditingSuspensionBan(s)}
                            style={{ ...smallOutlineStyle, padding: '3px 7px', fontSize: 11, marginLeft: 6 }}
                          >
                            Change
                          </button>
                        )}
                      </span>
                    )}
                  </td>
                  <td style={{ ...tableCellStyle, color: 'var(--muted)' }}>{s.notes || '—'}</td>
                  {isAdmin && (
                    <td style={tableCellStyle}>
                      {!s.isAutomatic ? (
                        <div style={{ display: 'flex', gap: 6, whiteSpace: 'nowrap' }}>
                          <button onClick={() => markFullyServed(s)} style={smallOutlineStyle}>
                            Mark served
                          </button>
                          <button onClick={() => removeSuspension(s.id)} style={smallOutlineStyle}>
                            Remove
                          </button>
                        </div>
                      ) : (
                        <span style={{ color: 'var(--muted)', fontSize: 12 }}>Automatic</span>
                      )}
                    </td>
                  )}
                </tr>

              ))}
            </tbody>
          </table>
        </div>
      )}

      <div style={{ ...cardStyle, marginBottom: 40 }}>
        <div style={{ fontWeight: 600, marginBottom: 10, fontSize: 14 }}>
          {isAdmin ? 'Add a ban' : 'Bans'}
        </div>
        {isAdmin ? (
          <>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, marginBottom: 8 }}>
          <input
            type="checkbox"
            checked={form.noTeam}
            onChange={(e) => setForm((p) => ({ ...p, noTeam: e.target.checked, teamId: '', playerId: '' }))}
          />
          Player has no current team (or isn't in a squad)
        </label>

        {form.noTeam ? (
          <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            <input
              placeholder="First name"
              value={form.firstName}
              onChange={(e) => setForm((p) => ({ ...p, firstName: e.target.value }))}
              style={{ ...fullSelectStyle, flex: 1 }}
            />
            <input
              placeholder="Last name"
              value={form.lastName}
              onChange={(e) => setForm((p) => ({ ...p, lastName: e.target.value }))}
              style={{ ...fullSelectStyle, flex: 1 }}
            />
          </div>
        ) : (
          <>
            <select
              value={form.teamId}
              onChange={(e) => {
                setForm((p) => ({ ...p, teamId: e.target.value, playerId: '' }))
                if (e.target.value) loadSquad(e.target.value)
              }}
              style={{ ...fullSelectStyle, marginBottom: 8 }}
            >
              <option value="">Select team…</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>

            <select
              value={form.playerId}
              onChange={(e) => setForm((p) => ({ ...p, playerId: e.target.value }))}
              disabled={!form.teamId}
              style={{ ...fullSelectStyle, marginBottom: 8 }}
            >
              <option value="">Select player…</option>
              {(squadByTeam[form.teamId] || []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.first_name} {p.last_name}
                </option>
              ))}
            </select>
          </>
        )}

        <input
          placeholder="Reason (e.g. Points threshold — 18 pts, Violent conduct)"
          value={form.reason}
          onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))}
          style={{ ...fullSelectStyle, marginBottom: 8 }}
        />

        <select
          value={form.banType}
          onChange={(e) => setForm((p) => ({ ...p, banType: e.target.value }))}
          style={{ ...fullSelectStyle, marginBottom: 8 }}
        >
          <option value="games">Fixed number of games</option>
          <option value="date">Available again from a date</option>
          <option value="indefinite">Indefinite / lifetime</option>
        </select>

        {form.banType === 'games' && (
          <input
            type="number"
            min="1"
            placeholder="Games banned"
            value={form.gamesBanned}
            onChange={(e) => setForm((p) => ({ ...p, gamesBanned: e.target.value }))}
            style={{ ...fullSelectStyle, marginBottom: 8 }}
          />
        )}

        {form.banType === 'date' && (
          <input
            type="date"
            value={form.availableFrom}
            onChange={(e) => setForm((p) => ({ ...p, availableFrom: e.target.value }))}
            style={{ ...fullSelectStyle, marginBottom: 8 }}
          />
        )}

        <input
          placeholder="Notes (optional)"
          value={form.notes}
          onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
          style={{ ...fullSelectStyle, marginBottom: 10 }}
        />

        <button onClick={addSuspension} style={{ ...smallButtonStyle, width: '100%' }}>
          Add ban
        </button>
          </>
        ) : (
          <p style={{ fontSize: 13, color: 'var(--muted)', margin: 0 }}>
            Only admins can add or change bans. Contact Iain if one needs updating.
          </p>
        )}
      </div>

      <h2 style={{ fontSize: 15, textTransform: 'uppercase', letterSpacing: 0.4, color: 'var(--brass)', marginBottom: 12 }}>
        Total Points by Team
      </h2>
      <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 12 }}>
        Calculated automatically from every recorded player card. Tap a team to see its players, cards and match-by-match points.
      </p>

      {displayTeamRows.length === 0 ? (
        <p style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 32 }}>No cards recorded yet.</p>
      ) : (
        <div style={{ marginBottom: 32 }}>
          {displayTeamRows.map((row) => (
              <div key={row.team.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
                <DisciplineDetailLink className="discipline-player-toggle discipline-team-points-toggle" to={`/discipline/points/${row.team.id}`} teamFilter={teamFilter}>
                  <span>{row.team.name}</span>
                  <strong>{row.points} <span aria-hidden="true">→</span></strong>
                </DisciplineDetailLink>

              </div>
          ))}
        </div>
      )}

      <h2 style={{ fontSize: 15, textTransform: 'uppercase', letterSpacing: 0.4, color: 'var(--brass)', marginBottom: 6 }}>
        Individual Player Points (2026/27)
      </h2>
      <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 12 }}>
        Calculated automatically from recorded cards. One yellow is 2 points; two yellows in the
        same match or a red card are 4 points.
        {' '}Tap a player to see when they received their cards.
      </p>
      <select
        value={teamFilter}
        onChange={(e) => setTeamFilter(e.target.value)}
        style={{ ...fullSelectStyle, marginBottom: 16 }}
        aria-label="Filter individual player points by team"
      >
        <option value="">All teams</option>
        {teams.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
      {filteredPlayerRows.length === 0 ? (
        <p style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 32 }}>No player points recorded yet.</p>
      ) : (
        <div className="discipline-points-scroll" style={{ overflowX: 'auto', marginBottom: 32 }}>
          <table className="discipline-points-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr>
                <th style={tableHeaderStyle}>Player</th>
                <th style={tableHeaderStyle}>Team</th>
                <th style={{ ...tableHeaderStyle, textAlign: 'center' }}>Points</th>
              </tr>
            </thead>
            <tbody>
              {filteredPlayerRows.map((row) => (
                <PlayerDisciplineRow key={row.player.id} row={row} cellStyle={tableCellStyle} teamFilter={teamFilter} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2 style={{ fontSize: 15, textTransform: 'uppercase', letterSpacing: 0.4, color: 'var(--brass)', marginBottom: 6 }}>
        Ban Thresholds
      </h2>
      <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 12 }}>
        Bans are added automatically when a player crosses a threshold. Yellow = 2 pts, red = 4
        pts (two yellows in the same match that make a red only count as 4, not 8).
      </p>

      <div style={{ ...cardStyle, marginBottom: 32 }}>
        {THRESHOLDS.map((t) => (
          <div
            key={t.points}
            style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '3px 0' }}
          >
            <span>{t.points}+ points</span>
            <span style={{ fontWeight: 600 }}>{t.ban}</span>
          </div>
        ))}
      </div>

      <h2 style={{ fontSize: 15, textTransform: 'uppercase', letterSpacing: 0.4, color: 'var(--brass)', marginBottom: 12 }}>
        Serious Offences
      </h2>
      {seriousRows.length === 0 ? (
        <p style={{ color: 'var(--muted)', fontSize: 14 }}>None recorded.</p>
      ) : (
        seriousRows.map((row) => (
          <div key={`${row.player.id}-${row.type}`} style={cardStyle}>
            <div style={{ fontWeight: 600 }}>
              {row.player.first_name} {row.player.last_name}
            </div>
            <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 6 }}>{row.team.name}</div>
            <div style={{ fontSize: 14 }}>
              {row.label} — offence #{row.offenceNumber}
            </div>
            <div style={{ fontSize: 13, color: '#B3261E', fontWeight: 600, marginTop: 4 }}>{row.ban}</div>
          </div>
        ))
      )}

      <h2 style={{ fontSize: 15, textTransform: 'uppercase', letterSpacing: 0.4, color: 'var(--brass)', marginTop: 36, marginBottom: 6 }}>
        Served Ban History
      </h2>
      <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 12 }}>
        Completed serious bans and other suspensions of three matches or more. Points-threshold bans are excluded.
      </p>
      {banHistory.length === 0 ? (
        <p style={{ color: 'var(--muted)', fontSize: 14 }}>No completed qualifying bans.</p>
      ) : (
        banHistory.map((ban) => (
          <div key={ban.id} style={cardStyle}>
            <div style={{ fontWeight: 600 }}>
              {ban.player.first_name} {ban.player.last_name}
            </div>
            <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 6 }}>
              {ban.team?.name || 'No team'}
            </div>
            <div style={{ fontSize: 14 }}>{ban.reason}</div>
            <div style={{ fontSize: 13, color: 'var(--muted)', fontWeight: 600, marginTop: 4 }}>
              {ban.summary}
            </div>
          </div>
        ))
      )}
    </div>
  )
}

const tableHeaderStyle = {
  textAlign: 'left',
  padding: '8px 10px',
  borderBottom: '2px solid var(--line)',
  color: 'var(--muted)',
  fontSize: 11,
  textTransform: 'uppercase',
  letterSpacing: 0.3,
  whiteSpace: 'nowrap',
}
const tableCellStyle = {
  padding: '9px 10px',
  borderBottom: '1px solid var(--line)',
  verticalAlign: 'middle',
}
const cardStyle = {
  border: '1px solid var(--line)',
  borderRadius: 8,
  padding: 14,
  marginBottom: 10,
}
const fullSelectStyle = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '10px 10px',
  border: '1px solid var(--line)',
  fontSize: 14,
  borderRadius: 6,
}
const smallButtonStyle = {
  padding: '8px 10px',
  background: 'var(--ink)',
  color: '#fff',
  border: 'none',
  fontSize: 13,
  borderRadius: 6,
  cursor: 'pointer',
}
const smallOutlineStyle = {
  padding: '8px 10px',
  background: 'none',
  color: 'var(--ink)',
  border: '1px solid var(--line)',
  fontSize: 13,
  borderRadius: 6,
  cursor: 'pointer',
}
