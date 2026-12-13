import { servedFixtures, hasRecordedDecision } from '../utils/suspensionProgress'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Document, ImageRun, Packer, PageOrientation, Paragraph } from 'docx'
import { jsPDF } from 'jspdf'
import { supabase } from '../supabaseClient'

const YELLOW_POINTS = 2
const RED_POINTS = 4
const THRESHOLDS = [
  { points: 10, ban: '1-match suspension' },
  { points: 18, ban: '3-match suspension' },
  { points: 24, ban: '5-match suspension' },
  { points: 28, ban: '7-match suspension' },
  { points: 30, ban: '10-match suspension' },
]
const SERIOUS_RULES = {
  opponent_abuse: { label: 'Abusive language (opponent)', tiers: [{ ban: 3 }] },
  official_abuse: { label: 'Abusive language (official)', tiers: [{ ban: 5 }, { months: 12 }] },
  discriminatory: { label: 'Discriminatory language', tiers: [{ ban: 3 }, { months: 12 }] },
  violent_conduct: { label: 'Violent conduct', tiers: [{ months: 12 }, { lifetime: true }] },
}

function dateKey(value) {
  return String(value || '').slice(0, 10)
}

function displayDate(value) {
  return new Date(`${dateKey(value)}T00:00:00`).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function fullName(player) {
  return `${player?.first_name || ''} ${player?.last_name || ''}`.trim()
}

function normalName(value) {
  return String(value || '').trim().replace(/\s+/g, ' ').toLowerCase()
}

function hasCurrentTeam(ban) {
  return Boolean(ban.team && normalName(ban.team) !== 'no team')
}

function gamesPlayedSince(fixtures, teamId, startDate, throughDate) {
  return servedFixtures(fixtures, teamId, startDate, throughDate).length
}

function wrapLines(ctx, text, maxWidth) {
  const words = String(text || '').split(/\s+/)
  const lines = []
  let line = ''
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line)
      line = word
    } else {
      line = next
    }
  }
  if (line) lines.push(line)
  return lines
}

function roundRect(ctx, x, y, width, height, radius, fill) {
  ctx.beginPath()
  ctx.roundRect(x, y, width, height, radius)
  ctx.fillStyle = fill
  ctx.fill()
}

function drawTitle(ctx, title, x, y) {
  ctx.fillStyle = '#b59025'
  ctx.font = '700 25px Arial'
  ctx.fillText(title.toUpperCase(), x, y)
}

function drawTable(ctx, { x, y, width, columns, rows, rowHeight = 48 }) {
  const headerHeight = 44
  const bodyHeight = rows.reduce((total, row) => total + (row.separator ? 36 : rowHeight), 0)
  roundRect(ctx, x, y, width, headerHeight + bodyHeight, 10, '#f4f6f8')
  ctx.fillStyle = '#17212b'
  ctx.fillRect(x, y, width, headerHeight)
  ctx.font = '700 16px Arial'
  ctx.fillStyle = '#ffffff'
  let cursor = x + 16
  for (const column of columns) {
    ctx.fillText(column.label, cursor, y + 28)
    cursor += width * column.ratio
  }

  let top = y + headerHeight
  rows.forEach((row, rowIndex) => {
    if (row.separator) {
      ctx.fillStyle = '#e7e1ce'
      ctx.fillRect(x, top, width, 36)
      ctx.fillStyle = '#17212b'
      ctx.font = '700 15px Arial'
      ctx.fillText(row.separator.toUpperCase(), x + 16, top + 24)
      top += 36
      return
    }
    if (rowIndex % 2 === 1) {
      ctx.fillStyle = '#e9edf0'
      ctx.fillRect(x, top, width, rowHeight)
    }
    ctx.font = '600 16px Arial'
    ctx.fillStyle = '#17212b'
    let cellX = x + 16
    columns.forEach((column) => {
      const value = row[column.key] ?? ''
      ctx.font = '600 16px Arial'
      ctx.fillStyle = '#17212b'
      if (column.key === 'cards' && value) {
        const cards = [...String(value).matchAll(/(\d+)([YR])/g)].flatMap((card) =>
          Array(Math.max(0, Number(card[1]))).fill(card[2])
        )
        cards.slice(0, 3).forEach((colour, cardIndex) => {
          const centerX = cellX + 14 + cardIndex * 27
          const centerY = top + rowHeight / 2
          ctx.beginPath()
          ctx.arc(centerX, centerY, 12, 0, Math.PI * 2)
          ctx.fillStyle = colour === 'Y' ? '#e7b82c' : '#ba3030'
          ctx.fill()
        })
        if (cards.length > 3) {
          ctx.fillStyle = '#17212b'
          ctx.fillText(`+${cards.length - 3}`, cellX + 85, top + rowHeight / 2 + 6)
        }
        cellX += width * column.ratio
        return
      }
      const lines = wrapLines(ctx, value, width * column.ratio - 22).slice(0, 2)
      lines.forEach((line, lineIndex) => ctx.fillText(line, cellX, top + 20 + lineIndex * 17))
      cellX += width * column.ratio
    })
    top += rowHeight
  })
  return y + headerHeight + bodyHeight
}

function drawTeamChart(ctx, { x, y, width, rows }) {
  const data = rows.length ? rows : [{ team: 'No points recorded', points: '0' }]
  const rowHeight = 51
  const chartHeight = 44 + data.length * rowHeight
  const labelWidth = width * 0.51
  const barWidth = width - labelWidth - 73
  const maximum = Math.max(10, ...data.map((row) => Number(row.points) || 0))
  roundRect(ctx, x, y, width, chartHeight, 10, '#f4f6f8')
  ctx.fillStyle = '#17212b'
  ctx.fillRect(x, y, width, 44)
  ctx.fillStyle = '#ffffff'
  ctx.font = '700 16px Arial'
  ctx.fillText('TEAM', x + 16, y + 28)
  ctx.fillText('SEASON DISCIPLINE POINTS', x + labelWidth, y + 28)

  data.forEach((row, index) => {
    const top = y + 44 + index * rowHeight
    if (index % 2 === 1) {
      ctx.fillStyle = '#e9edf0'
      ctx.fillRect(x, top, width, rowHeight)
    }
    ctx.fillStyle = '#17212b'
    ctx.font = '600 16px Arial'
    const nameLines = wrapLines(ctx, row.team, labelWidth - 25).slice(0, 2)
    nameLines.forEach((line, lineIndex) => ctx.fillText(line, x + 16, top + (nameLines.length === 2 ? 19 : 31) + lineIndex * 17))
    const value = Math.max(0, Number(row.points) || 0)
    roundRect(ctx, x + labelWidth, top + 17, barWidth, 17, 4, '#d8dee3')
    if (value > 0) roundRect(ctx, x + labelWidth, top + 17, Math.max(5, barWidth * value / maximum), 17, 4, '#b59025')
    ctx.textAlign = 'right'
    ctx.font = '800 19px Arial'
    ctx.fillText(String(value), x + width - 16, top + 32)
    ctx.textAlign = 'left'
  })
  return y + chartHeight
}

function makeGraphic({ reportDate, weekendRows, teamRows, bans, season }) {
  const width = 1600
  const margin = 60
  const columnGap = 40
  const columnWidth = (width - margin * 2 - columnGap) / 2
  const weekendHeight = 44 + Math.max(1, weekendRows.length) * 54
  const teamHeight = 44 + Math.max(1, teamRows.length) * 51
  const firstSectionBottom = 210 + Math.max(weekendHeight, teamHeight)
  const currentBans = bans.filter((ban) => !ban.indefinite)
  const indefiniteBans = Array.from(new Map(
    bans.filter((ban) => ban.indefinite).map((ban) => [normalName(ban.player), ban])
  ).values())
  const assignedCurrent = currentBans.filter(hasCurrentTeam)
  const unassignedCurrent = currentBans.filter((ban) => !hasCurrentTeam(ban))
  const assignedIndefinite = indefiniteBans.filter(hasCurrentTeam)
  const unassignedIndefinite = indefiniteBans.filter((ban) => !hasCurrentTeam(ban))
  const bansHeight = 44 + Math.max(1, currentBans.length) * 58 + (unassignedCurrent.length ? 36 : 0)
  const indefiniteContentHeight = 20 + Math.ceil(assignedIndefinite.length / 5) * 49
    + (unassignedIndefinite.length ? 31 + Math.ceil(unassignedIndefinite.length / 5) * 49 : 0)
  const bansY = firstSectionBottom + 55
  const tableEnd = bansY + 20 + bansHeight
  const indefiniteY = tableEnd + 60
  const endY = indefiniteBans.length ? indefiniteY + indefiniteContentHeight + 20 : tableEnd
  const height = Math.max(980, endY + 115)

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = '#17212b'
  ctx.fillRect(0, 0, width, 145)
  ctx.fillStyle = '#b59025'
  ctx.fillRect(0, 0, width, 13)

  ctx.fillStyle = '#ffffff'
  ctx.font = '800 42px Arial'
  ctx.fillText('ECFA WEEKLY DISCIPLINE', margin, 76)
  ctx.font = '600 21px Arial'
  ctx.fillStyle = '#d8dee3'
  ctx.fillText(`${season}  ·  Matchday: ${displayDate(reportDate)}`, margin, 113)

  ctx.textAlign = 'right'
  ctx.font = '700 17px Arial'
  ctx.fillStyle = '#f4cb59'
  ctx.fillText('YELLOW  2 PTS    ·    RED  4 PTS', width - margin, 76)
  ctx.textAlign = 'left'

  drawTitle(ctx, 'Cards this matchday', margin, 190)
  const weekendData = weekendRows.length ? weekendRows : [{ player: 'No cards recorded', team: '', cards: '', weekend: '', season: '' }]
  drawTable(ctx, {
    x: margin,
    y: 210,
    width: columnWidth,
    rowHeight: 54,
    columns: [
      { key: 'player', label: 'Player', ratio: 0.28 },
      { key: 'team', label: 'Team', ratio: 0.32 },
      { key: 'cards', label: 'Cards', ratio: 0.16 },
      { key: 'weekend', label: 'Day pts', ratio: 0.12 },
      { key: 'season', label: 'Total', ratio: 0.12 },
    ],
    rows: weekendData,
  })

  drawTitle(ctx, 'Total points by team', margin + columnWidth + columnGap, 190)
  drawTeamChart(ctx, {
    x: margin + columnWidth + columnGap,
    y: 210,
    width: columnWidth,
    rows: teamRows,
  })

  drawTitle(ctx, 'Current bans', margin, bansY)
  const banData = currentBans.length
    ? [...assignedCurrent, ...(unassignedCurrent.length ? [{ separator: 'No current team' }, ...unassignedCurrent] : [])]
    : [{ player: 'No current match or date bans', team: '', ban: '', progress: '' }]
  drawTable(ctx, {
    x: margin,
    y: bansY + 20,
    width: width - margin * 2,
    rowHeight: 58,
    columns: [
      { key: 'player', label: 'Player', ratio: 0.22 },
      { key: 'team', label: 'Team', ratio: 0.30 },
      { key: 'ban', label: 'Ban / reason', ratio: 0.28 },
      { key: 'progress', label: 'Status', ratio: 0.20 },
    ],
    rows: banData,
  })

  if (indefiniteBans.length) {
    drawTitle(ctx, 'Indefinite bans', margin, indefiniteY)
    ctx.font = '16px Arial'
    ctx.fillStyle = '#58636d'
    ctx.fillText('Players currently banned indefinitely', margin + 235, indefiniteY)
    const cellWidth = (width - margin * 2 - 4 * 12) / 5
    const drawNames = (items, startY) => items.forEach((ban, index) => {
      const x = margin + (index % 5) * (cellWidth + 12)
      const y = startY + Math.floor(index / 5) * 49
      roundRect(ctx, x, y, cellWidth, 39, 5, '#e9edf0')
      ctx.fillStyle = '#17212b'
      ctx.font = '700 16px Arial'
      ctx.fillText(ban.player || 'Unknown player', x + 11, y + 25, cellWidth - 22)
    })
    drawNames(assignedIndefinite, indefiniteY + 20)
    if (unassignedIndefinite.length) {
      const labelY = indefiniteY + 20 + Math.ceil(assignedIndefinite.length / 5) * 49
      ctx.fillStyle = '#58636d'
      ctx.font = '700 15px Arial'
      ctx.fillText('NO CURRENT TEAM', margin, labelY + 20)
      drawNames(unassignedIndefinite, labelY + 31)
    }
  }

  ctx.fillStyle = '#b59025'
  ctx.fillRect(margin, endY + 27, width - margin * 2, 3)
  ctx.font = '16px Arial'
  ctx.fillStyle = '#58636d'
  ctx.fillText('Generated from the live Edinburgh Churches Football Association website.', margin, endY + 58)

  return canvas
}

function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('The report file could not be created.')), 'image/png')
  })
}

function splitCanvasForA4(canvas) {
  const pageRatio = 210 / 297
  const sliceHeight = Math.floor(canvas.width * pageRatio)
  const slices = []
  for (let top = 0; top < canvas.height; top += sliceHeight) {
    const height = Math.min(sliceHeight, canvas.height - top)
    const slice = document.createElement('canvas')
    slice.width = canvas.width
    slice.height = height
    const context = slice.getContext('2d')
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, slice.width, slice.height)
    context.drawImage(canvas, 0, top, canvas.width, height, 0, 0, canvas.width, height)
    slices.push(slice)
  }
  return slices
}

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function WeeklyDisciplineReport() {
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState('')
  const [records, setRecords] = useState([])
  const [playerPoints, setPlayerPoints] = useState([])
  const [teamOverrides, setTeamOverrides] = useState({})
  const [teams, setTeams] = useState([])
  const [suspensions, setSuspensions] = useState([])
  const [fixtures, setFixtures] = useState([])
  const [season, setSeason] = useState('2026/27')
  const [reportDate, setReportDate] = useState('')
  const [graphicUrl, setGraphicUrl] = useState('')
  const [graphicBlob, setGraphicBlob] = useState(null)
  const [exporting, setExporting] = useState('')
  const [captionCopied, setCaptionCopied] = useState(false)
  const captionRef = useRef(null)
  const canvasRef = useRef(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      const [recordResult, pointResult, overrideResult, teamResult, suspensionResult, fixtureResult, competitionResult] = await Promise.all([
        supabase.from('discipline_records').select('id, card_type, card_count, serious_offence, notes, player:player_id(id, first_name, last_name), team:team_id(id, name), fixture:fixture_id(id, fixture_date)'),
        supabase.from('player_discipline_points').select('player_name, points, team_id, team_name_raw, team:team_id(id, name)').eq('season', '2026/27'),
        supabase.from('team_points_override').select('team_id, points'),
        supabase.from('teams').select('id, name').order('name'),
        supabase.from('suspensions').select('id, reason, games_banned, is_lifetime, games_served, status, notes, available_from, start_date, created_at, player:player_id(id, first_name, last_name), team:team_id(id, name)'),
        supabase.from('fixtures').select('id, fixture_date, status, home_team_id, away_team_id').eq('status', 'played').order('fixture_date'),
        supabase.from('competitions').select('season').limit(1),
      ])

      const failed = [recordResult, pointResult, overrideResult, teamResult, suspensionResult, fixtureResult].find((result) => result.error)
      if (failed) {
        if (!cancelled) setError('The weekly discipline data could not be loaded.')
        setLoading(false)
        return
      }

      if (!cancelled) {
        const loadedRecords = recordResult.data || []
        setRecords(loadedRecords)
        setPlayerPoints(pointResult.data || [])
        setTeams(teamResult.data || [])
        setSuspensions(suspensionResult.data || [])
        setFixtures(fixtureResult.data || [])
        setSeason(competitionResult.data?.[0]?.season || '2026/27')
        setTeamOverrides(Object.fromEntries((overrideResult.data || []).map((row) => [row.team_id, Number(row.points)])))
        const dates = loadedRecords.map((row) => dateKey(row.fixture?.fixture_date)).filter(Boolean).sort()
        setReportDate(dates[dates.length - 1] || new Date().toISOString().slice(0, 10))
        setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  const dateOptions = useMemo(
    () => Array.from(new Set(records.map((row) => dateKey(row.fixture?.fixture_date)).filter(Boolean))).sort().reverse(),
    [records]
  )

  const reportData = useMemo(() => {
    const gamesServed = (teamId, startDate) => gamesPlayedSince(fixtures, teamId, startDate, reportDate)
    const surnamesByName = new Map(
      [...records, ...suspensions].map((row) => [
        normalName(fullName(row.player)),
        String(row.player?.last_name || '').trim(),
      ])
    )
    const comparePlayers = (a, b) => {
      const surname = (name) => surnamesByName.get(normalName(name)) || String(name || '').trim().split(/\s+/).at(-1) || ''
      return surname(a.player).localeCompare(surname(b.player), 'en-GB', { sensitivity: 'base' })
        || a.player.localeCompare(b.player, 'en-GB', { sensitivity: 'base' })
        || (a.team || '').localeCompare(b.team || '')
    }
    const totalsByName = {}
    const teamTotals = {}
    const playerPointMap = new Map()
    const seasonMatchMap = new Map()

    // Recalculate cumulative totals through the selected matchday. The saved
    // snapshot tables are updated separately and can otherwise leave this
    // report one week behind the card records.
    for (const row of records.filter((record) => {
      const fixtureDate = dateKey(record.fixture?.fixture_date)
      return fixtureDate && fixtureDate <= reportDate
    })) {
      const playerName = fullName(row.player)
      const playerKey = row.player?.id || normalName(playerName)
      const matchKey = `${playerKey}::${row.fixture?.id || dateKey(row.fixture?.fixture_date)}::${row.team?.id || ''}`
      if (!seasonMatchMap.has(matchKey)) {
        seasonMatchMap.set(matchKey, {
          player: playerName,
          team: row.team?.name || 'No team',
          teamId: row.team?.id,
          yellow: 0,
          red: 0,
        })
      }
      const match = seasonMatchMap.get(matchKey)
      if (row.card_type === 'red') match.red += Number(row.card_count || 0)
      else match.yellow += Number(row.card_count || 0)
    }

    for (const match of seasonMatchMap.values()) {
      const points = match.red > 0 ? match.red * RED_POINTS : match.yellow * YELLOW_POINTS
      const nameKey = normalName(match.player)
      totalsByName[nameKey] = (totalsByName[nameKey] || 0) + points
      if (match.teamId) teamTotals[match.teamId] = (teamTotals[match.teamId] || 0) + points

      const existing = playerPointMap.get(nameKey)
      if (existing) {
        existing.points += points
      } else {
        playerPointMap.set(nameKey, {
          player: match.player,
          team: match.team,
          points,
        })
      }
    }

    const weekendMap = new Map()
    for (const row of records.filter((record) => dateKey(record.fixture?.fixture_date) === reportDate)) {
      const key = row.player?.id || normalName(fullName(row.player))
      if (!weekendMap.has(key)) weekendMap.set(key, { player: fullName(row.player), team: row.team?.name || 'No team', yellow: 0, red: 0 })
      const item = weekendMap.get(key)
      if (row.card_type === 'red') item.red += Number(row.card_count || 0)
      else item.yellow += Number(row.card_count || 0)
    }

    const weekendRows = Array.from(weekendMap.values()).map((row) => {
      const weekend = row.red > 0 ? row.red * RED_POINTS : row.yellow * YELLOW_POINTS
      const cardParts = []
      if (row.yellow) cardParts.push(`${row.yellow}Y`)
      if (row.red) cardParts.push(`${row.red}R`)
      return {
        player: row.player,
        team: row.team,
        cards: cardParts.join(' + '),
        weekend: String(weekend),
        season: String(totalsByName[normalName(row.player)] ?? weekend),
      }
    }).sort(comparePlayers)

    const teamRows = teams.map((team) => ({
      team: team.name,
      points: String(teamTotals[team.id] ?? 0),
    })).sort((a, b) => Number(b.points) - Number(a.points) || a.team.localeCompare(b.team))

    const thresholdBans = weekendRows.flatMap((row) => {
      const total = Number(row.season)
      const before = total - Number(row.weekend)
      return THRESHOLDS
        .filter((threshold) => before < threshold.points && total >= threshold.points)
        .map((threshold) => ({
          player: row.player, team: row.team, ban: threshold.ban,
          reason: `Discipline points threshold (${threshold.points} points)`,
          duration: `${Number.parseInt(threshold.ban, 10)} match${threshold.ban.startsWith('1-') ? '' : 'es'}`,
        }))
    })

    const seriousBansThisMatchday = records
      .filter((record) => dateKey(record.fixture?.fixture_date) === reportDate && record.serious_offence)
      .map((record) => {
        const rule = SERIOUS_RULES[record.serious_offence]
        const count = records.filter((prior) => prior.player?.id === record.player?.id && prior.serious_offence === record.serious_offence && dateKey(prior.fixture?.fixture_date) <= reportDate).length
        const tier = rule?.tiers[Math.min(count - 1, rule.tiers.length - 1)]
        return {
          player: fullName(record.player),
          team: record.team?.name || 'No team',
          ban: rule?.label || 'Serious-offence ban',
          reason: rule?.label || 'Serious offence',
          duration: tier?.lifetime ? 'Indefinite' : tier?.months ? `${tier.months} months` : tier?.ban ? `${tier.ban} matches` : 'Not specified',
        }
      })

    const seriousFixturePlayers = new Set(records.filter((record) => record.serious_offence)
      .map((record) => `${record.player?.id}::${record.fixture?.id}`))
    const regularRedRecords = new Map()
    for (const record of records.filter((row) => dateKey(row.fixture?.fixture_date) === reportDate && row.card_type === 'red' && Number(row.card_count || 0) > 0)) {
      const key = `${record.player?.id}::${record.fixture?.id}`
      if (!seriousFixturePlayers.has(key)) regularRedRecords.set(key, record)
    }
    const regularRedBansThisMatchday = Array.from(regularRedRecords.values()).map((record) => ({
      player: fullName(record.player),
      team: record.team?.name || 'No team',
      ban: 'Red card',
      reason: 'Red card',
      duration: '1 match',
    }))

    const manualBansThisMatchday = suspensions
      .filter((suspension) => dateKey(suspension.start_date || suspension.created_at) === reportDate)
      .map((suspension) => ({
        player: fullName(suspension.player),
        team: suspension.team?.name || 'No team',
        ban: suspension.reason || (suspension.is_lifetime ? 'Indefinite ban' : `${suspension.games_banned || ''}-match suspension`),
        reason: suspension.reason || 'Suspension',
        duration: suspension.is_lifetime ? 'Indefinite' : suspension.available_from
          ? `Until ${new Date(`${suspension.available_from}T00:00:00`).toLocaleDateString('en-GB')}`
          : suspension.games_banned ? `${suspension.games_banned} match${Number(suspension.games_banned) === 1 ? '' : 'es'}` : 'Not specified',
        manual: true,
      }))

    const newBanMap = new Map()
    for (const ban of [...thresholdBans, ...regularRedBansThisMatchday, ...seriousBansThisMatchday, ...manualBansThisMatchday]) {
      const key = `${normalName(ban.player)}::${normalName(ban.team)}`
      if (ban.player && (!newBanMap.has(key) || ban.manual)) newBanMap.set(key, ban)
    }
    const newBans = Array.from(newBanMap.values()).sort(comparePlayers)

    const newBanPlayers = new Set(newBans.map((ban) => normalName(ban.player)))
    const nearThresholds = Array.from(playerPointMap.values()).flatMap((player) => {
      const next = THRESHOLDS.find((threshold) => threshold.points > player.points)
      if (!next || next.points - player.points > 2 || newBanPlayers.has(normalName(player.player))) return []
      return [{ ...player, threshold: next.points, ban: next.ban }]
    }).sort(comparePlayers)

    const activeManual = suspensions.filter((suspension) => {
      if (suspension.status && suspension.status !== 'active') return false
      if (suspension.is_lifetime) return true
      if (suspension.available_from) return new Date(`${suspension.available_from}T23:59:59`) >= new Date()
      const served = suspension.team?.id
        ? gamesServed(suspension.team.id, suspension.start_date || suspension.created_at)
        : Number(suspension.games_served || 0)
      return !suspension.games_banned || served < suspension.games_banned
    })

    // A recorded decision still overrides the default sanction after it is served.
    const hasDecision = (playerId, offenceDate) => hasRecordedDecision(suspensions, playerId, offenceDate)
    const regularRedBans = new Map()
    for (const row of records.filter((record) => record.card_type === 'red' && Number(record.card_count || 0) > 0 && dateKey(record.fixture?.fixture_date) <= reportDate)) {
      const key = `${row.player?.id}::${row.fixture?.id}`
      if (seriousFixturePlayers.has(key) || hasDecision(row.player?.id, row.fixture?.fixture_date) || gamesServed(row.team?.id, row.fixture?.fixture_date) >= 1) continue
      regularRedBans.set(key, {
        player: fullName(row.player), team: row.team?.name || 'No team',
        ban: 'Red card - 1-match ban', progress: '0 served · 1 remaining', indefinite: false,
      })
    }
    const seriousGroups = new Map()
    for (const row of records.filter((record) => record.serious_offence)) {
      const key = `${row.player?.id}::${row.serious_offence}`
      if (!seriousGroups.has(key)) seriousGroups.set(key, { ...row, dates: [], count: 0 })
      const group = seriousGroups.get(key)
      group.count += 1
      if (row.fixture?.fixture_date) group.dates.push(dateKey(row.fixture.fixture_date))
    }

    const automatic = Array.from(seriousGroups.values()).map((row) => {
      const rule = SERIOUS_RULES[row.serious_offence]
      if (!rule) return null
      const tier = rule.tiers[Math.min(row.count - 1, rule.tiers.length - 1)]
      const startDate = row.dates.sort().at(-1)
      if (hasDecision(row.player?.id, startDate)) return null
      const served = gamesServed(row.team?.id, startDate)
      let active = true
      let progress = ''
      let ban = rule.label
      if (tier.lifetime) {
        ban += ' - lifetime ban'
        progress = 'Indefinite / lifetime'
      } else if (tier.ban) {
        active = served < tier.ban
        ban += ` - ${tier.ban}-match ban`
        progress = `${served} served · ${Math.max(0, tier.ban - served)} remaining`
      } else {
        const available = new Date(`${startDate}T00:00:00`)
        available.setFullYear(available.getFullYear() + 1)
        active = available >= new Date()
        ban += ' - minimum 12-month ban'
        progress = `Available ${available.toLocaleDateString('en-GB')}`
      }
      return active ? { ...row, ban, progress, indefinite: Boolean(tier.lifetime) } : null
    }).filter(Boolean)

    const manualBans = activeManual.map((row) => {
      const served = row.team?.id
        ? gamesServed(row.team.id, row.start_date || row.created_at)
        : Number(row.games_served || 0)
      return {
        player: fullName(row.player),
        team: row.team?.name || 'No team',
        ban: row.reason || (row.is_lifetime ? 'Indefinite ban' : 'Suspension'),
        indefinite: Boolean(row.is_lifetime),
        progress: row.is_lifetime
          ? 'Indefinite / lifetime'
          : row.available_from
            ? `Available ${new Date(`${row.available_from}T00:00:00`).toLocaleDateString('en-GB')}`
            : `${served} served · ${Math.max(0, Number(row.games_banned || 0) - served)} remaining`,
      }
    })

    const automaticBans = automatic.map((row) => ({
      player: fullName(row.player),
      team: row.team?.name || 'No team',
      ban: row.ban,
      progress: row.progress,
      indefinite: row.indefinite,
    }))

    const bans = [...automaticBans, ...regularRedBans.values(), ...manualBans].sort((a, b) => {
      const aHasTeam = a.team && a.team !== 'No team'
      const bHasTeam = b.team && b.team !== 'No team'
      if (aHasTeam !== bHasTeam) return aHasTeam ? -1 : 1
      return comparePlayers(a, b)
    })

    return { weekendRows, teamRows, bans, newBans, nearThresholds }
  }, [records, teams, suspensions, fixtures, reportDate])

  function generate() {
    setCaptionCopied(false)
    setGenerating(true)
    setError('')
    try {
      if (graphicUrl) URL.revokeObjectURL(graphicUrl)
      const canvas = makeGraphic({ reportDate, ...reportData, season })
      canvasRef.current = canvas
      canvas.toBlob((blob) => {
        if (!blob) {
          setError('The report graphic could not be created.')
          setGenerating(false)
          return
        }
        setGraphicBlob(blob)
        setGraphicUrl(URL.createObjectURL(blob))
        setGenerating(false)
      }, 'image/png')
    } catch (err) {
      setError(err.message || 'The report graphic could not be created.')
      setGenerating(false)
    }
  }

  function download() {
    if (!graphicBlob) return
    const link = document.createElement('a')
    link.href = graphicUrl
    link.download = `ecfa-weekly-discipline-${reportDate}.png`
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  async function downloadPdf() {
    if (!canvasRef.current) return
    setExporting('pdf')
    setError('')
    try {
      const slices = splitCanvasForA4(canvasRef.current)
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true })
      slices.forEach((slice, index) => {
        if (index) pdf.addPage('a4', 'landscape')
        const maxWidth = 281
        const maxHeight = 194
        const ratio = Math.min(maxWidth / slice.width, maxHeight / slice.height)
        const width = slice.width * ratio
        const height = slice.height * ratio
        pdf.addImage(slice.toDataURL('image/png'), 'PNG', (297 - width) / 2, (210 - height) / 2, width, height, undefined, 'FAST')
      })
      pdf.save(`ecfa-weekly-discipline-${reportDate}.pdf`)
    } catch (err) {
      setError(err.message || 'The PDF could not be created.')
    } finally {
      setExporting('')
    }
  }

  async function downloadWord() {
    if (!canvasRef.current) return
    setExporting('word')
    setError('')
    try {
      const slices = splitCanvasForA4(canvasRef.current)
      const sections = []
      for (const slice of slices) {
        const blob = await canvasToBlob(slice)
        const data = new Uint8Array(await blob.arrayBuffer())
        const width = 720
        const height = Math.round(width * slice.height / slice.width)
        sections.push({
          properties: {
            page: {
              size: { orientation: PageOrientation.LANDSCAPE },
              margin: { top: 360, right: 360, bottom: 360, left: 360 },
            },
          },
          children: [new Paragraph({
            children: [new ImageRun({ data, type: 'png', transformation: { width, height } })],
          })],
        })
      }
      const blob = await Packer.toBlob(new Document({ sections }))
      saveBlob(blob, `ecfa-weekly-discipline-${reportDate}.docx`)
    } catch (err) {
      setError(err.message || 'The Word document could not be created.')
    } finally {
      setExporting('')
    }
  }

  const shareText = useMemo(() => {
    const shareBans = reportData.newBans
    const newBanText = shareBans.length
      ? `NEW BANS:\n\n${shareBans.map((ban) => [
        `Player: ${ban.player}`,
        `Team: ${ban.team}`,
        `Reason: ${ban.reason || ban.ban}`,
        `Games banned for: ${ban.duration || 'Not specified'}`,
      ].join('\n')).join('\n\n')}`
      : 'NEW BANS: None picked up this matchday.'
    const thresholdText = reportData.nearThresholds.length
      ? ['CLOSE TO A THRESHOLD BAN:', ...reportData.nearThresholds.map((player) => `${player.player} (${player.team}) — ${player.points} points; ${player.threshold - player.points} point${player.threshold - player.points === 1 ? '' : 's'} from ${player.ban}`)].join('\n')
      : 'No players are within 2 points of a threshold ban.'
    return [`ECFA weekly disciplinary update — ${displayDate(reportDate)}`, newBanText, thresholdText].join('\n\n')
  }, [reportData, reportDate])

  async function copyCaption() {
    try {
      await navigator.clipboard.writeText(shareText)
      setCaptionCopied(true)
    } catch {
      captionRef.current?.focus()
      captionRef.current?.select()
      setError('Select and copy the caption below, then paste it into WhatsApp.')
    }
  }

  function shareTextToWhatsApp() {
    window.location.href = `https://wa.me/?text=${encodeURIComponent(shareText)}`
  }

  async function share() {
    if (!graphicBlob) return
    const file = new File([graphicBlob], `ecfa-weekly-discipline-${reportDate}.png`, { type: 'image/png' })
    const shareData = {
      title: 'ECFA Weekly Discipline',
      text: shareText,
      files: [file],
    }
    if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
      try {
        await navigator.share(shareData)
        return
      } catch (err) {
        if (err?.name === 'AbortError') return
      }
    }
    download()
    window.location.href = `https://wa.me/?text=${encodeURIComponent(shareData.text + ' - attach the downloaded ECFA graphic')}`
  }

  if (loading) return <div className="container" style={{ padding: 48 }}>Loading weekly discipline data…</div>

  return (
    <div className="container" style={{ padding: '32px 20px 48px', maxWidth: 900 }}>
      <Link to="/discipline" style={{ color: 'var(--brass)', fontWeight: 700, fontSize: 13 }}>← Back to discipline</Link>
      <h1 style={{ fontSize: 28, margin: '22px 0 4px' }}>Weekly Discipline Report</h1>
      <p style={{ color: 'var(--muted)', marginBottom: 24 }}>
        Generate the matchday cards, season player totals, team points and every current ban.
      </p>

      {error && <div style={{ padding: 12, marginBottom: 16, border: '1px solid #b3261e', color: '#b3261e', borderRadius: 6 }}>{error}</div>}

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', padding: 16, border: '1px solid var(--line)', borderRadius: 8, marginBottom: 24 }}>
        <label style={{ flex: '1 1 230px', fontSize: 13, fontWeight: 700 }}>
          Matchday
          <select value={reportDate} onChange={(event) => setReportDate(event.target.value)} style={selectStyle}>
            {dateOptions.map((date) => <option key={date} value={date}>{displayDate(date)}</option>)}
          </select>
        </label>
        <button onClick={generate} disabled={!reportDate || generating} style={primaryButtonStyle}>
          {generating ? 'Generating…' : 'Generate discipline report'}
        </button>
      </div>

      {graphicUrl && (
        <>
          <img src={graphicUrl} alt={`ECFA weekly discipline report for ${displayDate(reportDate)}`} style={{ width: '100%', display: 'block', border: '1px solid var(--line)', borderRadius: 8, marginBottom: 14 }} />
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button onClick={share} style={{ ...primaryButtonStyle, flex: '1 1 220px' }}>Share graphic</button>
            <button onClick={shareTextToWhatsApp} style={{ ...secondaryButtonStyle, flex: '1 1 220px' }}>Share text to WhatsApp</button>
            <button onClick={downloadPdf} disabled={Boolean(exporting)} style={{ ...secondaryButtonStyle, flex: '1 1 150px' }}>{exporting === 'pdf' ? 'Creating PDF…' : 'Download PDF'}</button>
            <button onClick={downloadWord} disabled={Boolean(exporting)} style={{ ...secondaryButtonStyle, flex: '1 1 150px' }}>{exporting === 'word' ? 'Creating Word…' : 'Download Word'}</button>
            <button onClick={download} style={{ ...secondaryButtonStyle, flex: '1 1 180px' }}>Download graphic</button>
          </div>
          <p style={{ color: 'var(--muted)', fontSize: 12 }}>
            WhatsApp may leave out the caption when sharing a graphic. Use Share text to WhatsApp to send the ban details separately, or copy the caption and paste it alongside the image.
          </p>
          <label htmlFor="discipline-caption" style={{ display: 'block', fontWeight: 700, marginBottom: 8 }}>WhatsApp caption — ban lengths and reasons</label>
          <textarea id="discipline-caption" ref={captionRef} readOnly value={shareText} rows={12} style={{ ...selectStyle, resize: 'vertical', fontSize: 16 }} />
          <button onClick={copyCaption} style={{ ...secondaryButtonStyle, marginTop: 10 }}>{captionCopied ? 'Caption copied' : 'Copy caption'}</button>
          <span role="status" style={{ marginLeft: 10 }}>{captionCopied ? 'Paste into WhatsApp with the graphic.' : ''}</span>
        </>
      )}
    </div>
  )
}

const selectStyle = {
  width: '100%',
  boxSizing: 'border-box',
  display: 'block',
  marginTop: 7,
  padding: '10px 12px',
  border: '1px solid var(--line)',
  borderRadius: 6,
  background: '#fff',
  fontSize: 14,
}
const primaryButtonStyle = {
  alignSelf: 'flex-end',
  minHeight: 42,
  padding: '10px 16px',
  border: 0,
  borderRadius: 6,
  background: 'var(--ink)',
  color: '#fff',
  fontWeight: 800,
  cursor: 'pointer',
}
const secondaryButtonStyle = {
  ...primaryButtonStyle,
  background: '#fff',
  color: 'var(--ink)',
  border: '1px solid var(--line)',
}
