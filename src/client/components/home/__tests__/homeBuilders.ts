import { buildDecision, buildFindingView } from '#core/__tests__/coreBuilders.ts'
import type { Decision } from '#core/decision.ts'
import type { EffectiveDecision } from '#core/effectiveDecision.ts'
import type { FindingView } from '#core/findingView.ts'
import type { InboxItem } from '#core/inbox/inboxItem.ts'
import { workFindings, type WorkFinding } from '@/components/home/workFinding'
import type { HomeFilter } from '@/components/home/homeFilter'
import { homeInbox, type HomeInbox } from '@/components/home/homeInbox'
import type { HomeTask } from '@/components/home/homeTasks'
import { inboxTasks } from '@/components/home/homeTasks'
import type { TodoEntry } from '@/components/home/todoEntry'
import { todoEntries } from '@/components/home/todoList'

export const TODAY = '2026-12-01'
export const NO_FILTER: HomeFilter = { cell: null, due: null }

/**
 * Returns the local end of a day, as the decision form stores an expiry.
 * @param {number} days - Days from today
 * @returns {string} - ISO timestamp
 */
export const endOfDay = (days: number): string =>
  new Date(2026, 11, 1 + days, 23, 59, 59).toISOString()

let nextId = 1

/**
 * Builds an open finding with a governing decision in a state.
 * @param {Partial<FindingView>} finding - Finding fields
 * @param {Partial<Decision> | null} decision - Decision fields, null for an undecided finding
 * @param {EffectiveDecision | null} effective - State, by default the one of the fields
 * @returns {FindingView} - Finding
 */
export const finding = (
  finding: Partial<FindingView> = {},
  decision: Partial<Decision> | null = null,
  effective: EffectiveDecision | null = null,
): FindingView => {
  const id = nextId++
  const view = buildFindingView({ id, vulnId: `CVE-2099-${10000 + id}`, ...finding })

  if (decision === null) {
    return { ...view, decision: null, effective: null, inInbox: true }
  }

  const full = buildDecision({ id: 1000 + id, vulnId: view.vulnId, ...decision })
  const past = full.expiresAt !== null && full.expiresAt < new Date(2026, 11, 1, 10).toISOString()
  const natural: EffectiveDecision = past
    ? { state: 'expired', expiresAt: full.expiresAt! }
    : { state: full.status === 'fix_planned' ? 'fix_planned' : 'active' }
  const state = effective ?? natural

  return {
    ...view,
    decision: full,
    effective: state,
    inInbox: state.state !== 'active' && state.state !== 'fix_planned',
  }
}

/**
 * Builds a planned fix on a finding.
 * @param {Partial<FindingView>} view - Finding fields
 * @param {number | null} inDays - Due day from today, null for none
 * @param {Partial<Decision>} decision - Decision fields
 * @returns {FindingView} - Finding
 */
export const planned = (
  view: Partial<FindingView>,
  inDays: number | null,
  decision: Partial<Decision> = {},
): FindingView =>
  finding(view, {
    status: 'fix_planned',
    expiresAt: inDays === null ? null : endOfDay(inDays),
    reason: 'bump it',
    ...decision,
  })

/**
 * Builds a fix that waits for upstream.
 * @param {Partial<FindingView>} view - Finding fields
 * @param {number} inDays - Review day from today
 * @returns {FindingView} - Finding
 */
export const waits = (view: Partial<FindingView>, inDays: number): FindingView =>
  planned(view, inDays, { upstreamPending: true, waitingFor: 'libexample 2.0' })

export interface HomeLists {
  work: WorkFinding[]
  inbox: HomeInbox
  todo: (filter?: HomeFilter, matching?: WorkFinding[]) => TodoEntry[]
}

/**
 * Derives the Home lists from findings and Inbox items as the view does.
 * @param {FindingView[]} findings - Findings
 * @param {InboxItem[]} items - Inbox items
 * @param {HomeTask[]} extra - Further tasks
 * @returns {HomeLists} - Work, Inbox facts and the to-do list
 */
export const homeLists = (
  findings: FindingView[],
  items: InboxItem[] = [],
  extra: HomeTask[] = [],
): HomeLists => {
  const work = workFindings(findings, { actions: new Map(), showKev: true })
  const inbox = homeInbox({ items, findings, work, today: TODAY, showKev: true })

  return {
    work,
    inbox,
    todo: (filter = NO_FILTER, matching = work) =>
      todoEntries({
        work,
        matching,
        tasks: [...inboxTasks(inbox.uncovered), ...extra],
        inbox,
        filter,
        today: TODAY,
      }),
  }
}

/**
 * Builds a mix of every state: planned in all buckets, overdue, upstream, undecided, scope all,
 * re-opened, expired, revoked, accepted and not affected.
 * @returns {FindingView[]} - Findings
 */
export const everyState = (): FindingView[] => {
  const all = { id: 5000, scope: 'all', imageRef: null } as const
  const reopened = {
    state: 'reopened',
    reopenedAt: null,
    reason: 'severity_rose',
    imageRef: 'r/reopened',
  } as unknown as EffectiveDecision

  return [
    planned({ imageRef: 'r/a', severity: 'Critical', exposure: 'public', kev: true }, -5),
    planned({ imageRef: 'r/a', severity: 'High', exposure: 'public' }, 2),
    planned({ imageRef: 'r/b', severity: 'Medium', exposure: 'gated' }, 0),
    planned({ imageRef: 'r/c', severity: 'Low', exposure: 'internal' }, 30),
    planned({ imageRef: 'r/d', severity: 'Unknown', exposure: null }, null),
    planned({ imageRef: 'r/e', vulnId: 'CVE-ALL', severity: 'High', exposure: 'public' }, 9, all),
    planned({ imageRef: 'r/f', vulnId: 'CVE-ALL', severity: 'High', exposure: null }, 9, all),
    waits({ imageRef: 'r/g', severity: 'High', exposure: 'internal' }, -3),
    waits({ imageRef: 'r/g', severity: 'High', exposure: 'internal' }, 60),
    waits({ imageRef: 'r/h', severity: 'Medium', exposure: 'gated' }, 4),
    finding({ imageRef: 'r/i', severity: 'High', exposure: 'public' }),
    finding({ imageRef: 'r/j', severity: 'Low' }, { status: 'accepted', expiresAt: endOfDay(-9) }),
    finding({ imageRef: 'r/reopened' }, { status: 'fix_planned' }, reopened),
    finding({ imageRef: 'r/k' }, { status: 'accepted' }),
    finding({ imageRef: 'r/l' }, { status: 'not_affected' }),
    planned({ imageRef: 'r/gone', resolvedAt: '2026-11-30T00:00:00.000Z' }, -1),
  ]
}
