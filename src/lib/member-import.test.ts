import { describe, expect, it } from 'vitest'
import { cleanTeams, detectColumns, hasNameColumns, MAX_TEAMS_PER_PERSON, planTeams, rowsToMembers, splitTeams } from './member-import'

describe('detectColumns', () => {
  it('recognises common export headers regardless of case and separators', () => {
    const cols = detectColumns(['First_Name', 'LAST NAME', 'E-mail', 'Cell Phone', 'Member Status', 'Something else'])
    expect(cols).toMatchObject({ first_name: 0, last_name: 1, email: 2, phone: 3, status: 4, notes: -1 })
    expect(hasNameColumns(cols)).toBe(true)
  })

  it('needs a first name or full name column', () => {
    expect(hasNameColumns(detectColumns(['Email', 'Phone']))).toBe(false)
  })
})

describe('rowsToMembers', () => {
  it('splits a single name column in either order', () => {
    const cols = detectColumns(['Name'])
    const { members } = rowsToMembers([['Johnson, Sarah'], ['Marcus de la Cruz']], cols)
    expect(members.map((m) => [m.first_name, m.last_name])).toEqual([
      ['Sarah', 'Johnson'],
      ['Marcus', 'de la Cruz'],
    ])
  })

  it('drops invalid emails, maps statuses and skips rows without a name', () => {
    const cols = detectColumns(['First name', 'Last name', 'Email', 'Status'])
    const { members, skipped } = rowsToMembers([
      ['Ana', 'Ruiz', 'ANA@Example.com', 'Visitor'],
      ['Tom', 'Becker', 'tom@example', 'Moved away'],
      ['', 'Nobody', 'x@example.com', ''],
    ], cols)
    expect(skipped).toBe(1)
    expect(members[0]).toMatchObject({ email: 'ana@example.com', status: 'pending' })
    expect(members[1]).toMatchObject({ email: null, status: 'inactive' })
  })
})

describe('teams from the file', () => {
  it('finds a team or ministry column', () => {
    expect(detectColumns(['Name', 'Email', 'Ministry']).teams).toBe(2)
    expect(detectColumns(['Name', 'Serving Teams']).teams).toBe(1)
    expect(detectColumns(['Name', 'Email']).teams).toBe(-1)
  })

  it('splits a cell into teams without repeats', () => {
    expect(splitTeams('Greeters; Nursery, Parking | greeters')).toEqual(['Greeters', 'Nursery', 'Parking'])
    expect(splitTeams('  Sound   Tech  ')).toEqual(['Sound Tech'])
    expect(splitTeams('')).toEqual([])
    const many = Array.from({ length: 15 }, (_, i) => `Team ${i}`).join(',')
    expect(splitTeams(many)).toHaveLength(MAX_TEAMS_PER_PERSON)
  })

  it('reads the teams into each person', () => {
    const cols = detectColumns(['First name', 'Last name', 'Team'])
    const { members } = rowsToMembers([['Ana', 'Ruiz', 'Greeters, Nursery'], ['Tom', 'Becker', '']], cols)
    expect(members.map((m) => m.teams)).toEqual([['Greeters', 'Nursery'], []])
  })

  it('cleans teams sent to the server', () => {
    expect(cleanTeams(['Greeters', 7, ' Nursery ', 'greeters'])).toEqual(['Greeters', 'Nursery'])
    expect(cleanTeams('Greeters')).toEqual([])
  })

  it('creates only the teams that are missing, matching names without case', () => {
    const plan = planTeams(
      [
        { memberId: 'm1', teams: ['greeters', 'Nursery'] },
        { memberId: 'm2', teams: ['Nursery', 'Parking'] },
      ],
      [{ name: 'Greeters' }],
    )
    expect(plan.create).toEqual(['Nursery', 'Parking'])
    expect(plan.links).toEqual([
      { memberId: 'm1', teamKey: 'greeters' },
      { memberId: 'm1', teamKey: 'nursery' },
      { memberId: 'm2', teamKey: 'nursery' },
      { memberId: 'm2', teamKey: 'parking' },
    ])
  })

  it('caps how many new teams one import can create', () => {
    const plan = planTeams([{ memberId: 'm1', teams: ['A', 'B', 'C'] }], [], 2)
    expect(plan.create).toEqual(['A', 'B'])
    expect(plan.links.map((l) => l.teamKey)).toEqual(['a', 'b'])
  })
})
