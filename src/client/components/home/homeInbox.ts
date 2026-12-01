import type { FindingView } from '#core/findingView.ts'
import { concernsFinding } from '#core/inbox/findingInboxItems.ts'
import type { InboxItem } from '#core/inbox/inboxItem.ts'
import { isWaiting } from '@/components/home/todoList'
import type { WorkFinding } from '@/components/home/workFinding'

/** What the Inbox adds to the Home lists */
export interface HomeInbox {
  uncovered: InboxItem[] // items that concern no finding of a To do row
  proposals: ReadonlyMap<number, number[]> // open proposal ids per finding of a To do row
  newKev: ReadonlySet<number> // findings of To do rows that are newly KEV listed
}

export interface HomeInboxSource {
  items: readonly InboxItem[]
  findings: readonly FindingView[]
  work: readonly WorkFinding[]
  today: string
  showKev: boolean
}

/**
 * Splits the Inbox into items the To do rows already stand for and the others, so nothing is
 * listed twice. Findings that only wait for upstream have no To do row.
 * @param {HomeInboxSource} source - Inbox items, findings, open work, today and KEV visibility
 * @returns {HomeInbox} - Uncovered items, proposals and new KEV listings of the rows
 */
export const homeInbox = ({
  items,
  findings,
  work,
  today,
  showKev,
}: HomeInboxSource): HomeInbox => {
  const listed = new Set(
    work.filter((finding) => !isWaiting(finding, today)).map((finding) => finding.id),
  )
  const byVuln = new Map<string, FindingView[]>()
  const vulns = new Set(items.map((item) => item.vulnId))
  const uncovered: InboxItem[] = []
  const proposals = new Map<number, number[]>()
  const newKev = new Set<number>()

  for (const finding of findings) {
    if (finding.resolvedAt === null && vulns.has(finding.vulnId) && listed.has(finding.id)) {
      byVuln.set(finding.vulnId, [...(byVuln.get(finding.vulnId) ?? []), finding])
    }
  }

  for (const item of items) {
    if (item.kind === 'kev' && !showKev) {
      continue
    }

    const concerned = (byVuln.get(item.vulnId) ?? []).filter((finding) =>
      concernsFinding(item, finding),
    )

    if (concerned.length === 0) {
      uncovered.push(item)
    }

    for (const { id } of concerned) {
      if (item.kind === 'proposal') {
        proposals.set(id, [...(proposals.get(id) ?? []), item.refs.proposalId])
      } else if (item.kind === 'kev') {
        newKev.add(id)
      }
    }
  }

  return { uncovered, proposals, newKev }
}
