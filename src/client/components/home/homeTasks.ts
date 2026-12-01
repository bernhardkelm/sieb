import type { RouteLocationRaw } from 'vue-router'

import type { CheckView } from '#core/check.ts'
import type { ExposureFilter } from '#core/exposure.ts'
import type { FindingView } from '#core/findingView.ts'
import { INBOX_KINDS, type InboxItem, type InboxKind } from '#core/inbox/inboxItem.ts'
import type { Severity } from '#core/severity.ts'
import { DAY_MS } from '#core/timeUnits.ts'
import { countOf } from '@/format/count'
import { shortImageName } from '@/format/imageName'
import { INBOX_ITEM_QUERY, ROUTE_NAMES } from '@/router/routeNames'

/** Thing to do that is not a group of findings that need work */
export interface HomeTask {
  key: string
  kind: 'inbox' | 'check'
  subject: string
  what: string
  kev: boolean
  severity: Severity | null // set for a single KEV listing only
  exposure: ExposureFilter | null
  to: RouteLocationRaw
}

type GroupedKind = Exclude<InboxKind, 'kev'>

const GROUP_TEXTS: Record<GroupedKind, { subject: (count: number) => string; what: string }> = {
  proposal: { subject: (count) => countOf(count, 'proposal'), what: 'Accept or reject' },
  reopened: {
    subject: (count) => countOf(count, 're-opened decision'),
    what: 'Confirm or decide again',
  },
  expiring: {
    subject: (count) => countOf(count, 'decision expires', 'decisions expire'),
    what: 'Renew or decide again',
  },
}

const FAILED_CHECK_DAYS = 7

/**
 * Builds the task of a new KEV listing on a finding without a To do row.
 * @param {InboxItem} item - Inbox item of kind kev
 * @returns {HomeTask} - Task
 */
const kevTask = (item: InboxItem): HomeTask => ({
  key: item.key,
  kind: 'inbox',
  subject: item.imageRef === null ? item.vulnId : shortImageName(item.imageRef),
  what: `${item.vulnId} is newly KEV listed, check the decision`,
  kev: true,
  severity: item.severity,
  exposure: item.exposure ?? 'unknown',
  to: { name: ROUTE_NAMES.INBOX, query: { [INBOX_ITEM_QUERY]: item.key } },
})

/**
 * Builds the tasks of Inbox items that no To do row stands for: one per new KEV listing, one per
 * other kind.
 * @param {readonly InboxItem[]} items - Uncovered Inbox items
 * @returns {HomeTask[]} - Tasks
 */
export const inboxTasks = (items: readonly InboxItem[]): HomeTask[] => [
  ...items.filter(({ kind }) => kind === 'kev').map(kevTask),
  ...INBOX_KINDS.flatMap((kind): HomeTask[] => {
    const count = items.filter((item) => item.kind === kind).length

    return kind === 'kev' || count === 0
      ? []
      : [
          {
            key: `inbox:${kind}`,
            kind: 'inbox',
            subject: GROUP_TEXTS[kind].subject(count),
            what: GROUP_TEXTS[kind].what,
            kev: false,
            severity: null,
            exposure: null,
            to: { name: ROUTE_NAMES.INBOX, query: { kind } },
          },
        ]
  }),
]

export interface FailedCheckSource {
  latest: readonly CheckView[] // latest check per finding
  findings: readonly Pick<FindingView, 'id' | 'inInbox'>[]
  proposals: ReadonlyMap<number, number[]> // open proposals per finding
  now: Date
}

/**
 * Builds the task for failed checks somebody still has to look at: the latest check of a finding
 * failed within a week, and the finding is neither decided nor covered by an open proposal.
 * @param {FailedCheckSource} source - Latest checks, findings, open proposals and time
 * @returns {HomeTask[]} - One task, none without such checks
 */
export const failedCheckTasks = ({
  latest,
  findings,
  proposals,
  now,
}: FailedCheckSource): HomeTask[] => {
  const undecided = new Set(findings.filter(({ inInbox }) => inInbox).map(({ id }) => id))
  const failed = latest.filter(
    (check) =>
      check.state === 'failed' &&
      undecided.has(check.findingId) &&
      !proposals.has(check.findingId) &&
      now.getTime() - Date.parse(check.finishedAt ?? check.createdAt) < FAILED_CHECK_DAYS * DAY_MS,
  )

  return failed.length === 0
    ? []
    : [
        {
          key: 'checks:failed',
          kind: 'check',
          subject: countOf(failed.length, 'failed check'),
          what: 'Retry or triage by hand',
          kev: false,
          severity: null,
          exposure: null,
          to: { name: ROUTE_NAMES.CHECKS },
        },
      ]
}
