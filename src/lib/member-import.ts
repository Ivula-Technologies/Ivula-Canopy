// Turns a spreadsheet export (Excel, Google Sheets, Planning Center, Breeze,
// ChurchTrac...) into member rows by recognising common column names.

export interface ImportedMember {
  first_name: string
  last_name: string
  email: string | null
  phone: string | null
  address: string | null
  status: 'active' | 'inactive' | 'pending'
  notes: string | null
  /** Serving teams or ministries named in the file, e.g. "Greeters; Nursery". */
  teams: string[]
}

/** At most this many teams per person, so one odd cell can't create dozens. */
export const MAX_TEAMS_PER_PERSON = 10

const COLUMN_NAMES: Record<keyof ImportedMember | 'full_name', string[]> = {
  first_name: ['first name', 'firstname', 'first', 'given name', 'preferred name'],
  last_name: ['last name', 'lastname', 'last', 'surname', 'family name'],
  full_name: ['name', 'full name', 'fullname', 'member name', 'member'],
  email: ['email', 'email address', 'e-mail', 'home email', 'primary email', 'personal email'],
  phone: ['phone', 'phone number', 'mobile', 'mobile phone', 'cell', 'cell phone', 'home phone', 'primary phone', 'telephone'],
  address: ['address', 'street address', 'home address', 'address line 1', 'street'],
  status: ['status', 'membership status', 'member status'],
  notes: ['notes', 'note', 'comments'],
  teams: ['team', 'teams', 'team name', 'team names', 'ministry', 'ministries', 'serving team', 'serving teams', 'volunteer team', 'volunteer teams', 'serving area', 'serving areas', 'serves on'],
}

const normalize = (h: string) => h.toLowerCase().replace(/[_.]/g, ' ').replace(/\s+/g, ' ').trim()

export function detectColumns(header: string[]) {
  const names = header.map(normalize)
  const find = (key: keyof typeof COLUMN_NAMES) => {
    for (const alias of COLUMN_NAMES[key]) {
      const i = names.indexOf(alias)
      if (i !== -1) return i
    }
    return -1
  }
  return {
    first_name: find('first_name'),
    last_name: find('last_name'),
    full_name: find('full_name'),
    email: find('email'),
    phone: find('phone'),
    address: find('address'),
    status: find('status'),
    notes: find('notes'),
    teams: find('teams'),
  }
}

export type DetectedColumns = ReturnType<typeof detectColumns>

export function hasNameColumns(cols: DetectedColumns) {
  return cols.full_name !== -1 || cols.first_name !== -1
}

/** "Greeters; Nursery, Parking" -> ["Greeters", "Nursery", "Parking"], without repeats. */
export function splitTeams(value: string): string[] {
  const teams: string[] = []
  const seen = new Set<string>()
  for (const part of value.split(/[,;|\n]/)) {
    const name = part.replace(/\s+/g, ' ').trim().slice(0, 80)
    const key = name.toLowerCase()
    if (!name || seen.has(key)) continue
    seen.add(key)
    teams.push(name)
    if (teams.length === MAX_TEAMS_PER_PERSON) break
  }
  return teams
}

function toStatus(value: string): ImportedMember['status'] {
  const v = value.toLowerCase()
  if (/inactive|former|deceased|moved|archived/.test(v)) return 'inactive'
  if (/pending|prospect|visitor|guest/.test(v)) return 'pending'
  return 'active'
}

export function rowsToMembers(rows: string[][], cols: DetectedColumns) {
  const members: ImportedMember[] = []
  let skipped = 0
  const cell = (row: string[], i: number) => (i === -1 ? '' : (row[i] ?? '').trim())

  for (const row of rows) {
    let first = cell(row, cols.first_name)
    let last = cell(row, cols.last_name)
    if (!first && !last && cols.full_name !== -1) {
      const full = cell(row, cols.full_name)
      // "Smith, John" or "John Smith"
      if (full.includes(',')) {
        const [l, f] = full.split(',', 2)
        first = (f || '').trim(); last = l.trim()
      } else {
        const parts = full.split(/\s+/)
        first = parts.shift() || ''; last = parts.join(' ')
      }
    }
    if (!first) { skipped++; continue }
    const email = cell(row, cols.email).toLowerCase()
    members.push({
      first_name: first.slice(0, 100),
      last_name: last.slice(0, 100),
      email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null,
      phone: cell(row, cols.phone).slice(0, 40) || null,
      address: cell(row, cols.address).slice(0, 300) || null,
      status: toStatus(cell(row, cols.status)),
      notes: cell(row, cols.notes).slice(0, 2000) || null,
      teams: splitTeams(cell(row, cols.teams)),
    })
  }
  return { members, skipped }
}

/** Cleans the teams sent for one person: strings only, trimmed, no repeats, at most MAX_TEAMS_PER_PERSON. */
export function cleanTeams(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return splitTeams(value.filter((t): t is string => typeof t === 'string').join(';'))
}

export type TeamPlan = {
  /** Team names to create, as first written in the file. */
  create: string[]
  /** One entry per person and team, by lower-case team name. */
  links: { memberId: string; teamKey: string }[]
}

/**
 * Which teams an import has to create and who joins which team. Names match
 * existing teams without regard to case, so "greeters" joins "Greeters".
 */
export function planTeams(people: { memberId: string; teams: string[] }[], existing: { name: string }[], maxNew = 50): TeamPlan {
  const known = new Set(existing.map((t) => t.name.trim().toLowerCase()))
  const create: string[] = []
  const links: TeamPlan['links'] = []
  for (const person of people) {
    for (const team of person.teams) {
      const key = team.toLowerCase()
      if (!known.has(key)) {
        if (create.length >= maxNew) continue
        known.add(key)
        create.push(team)
      }
      links.push({ memberId: person.memberId, teamKey: key })
    }
  }
  return { create, links }
}
