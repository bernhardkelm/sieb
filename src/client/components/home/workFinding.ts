import { compareExposure, type Exposure } from '#core/exposure.ts'
import type { FindingView } from '#core/findingView.ts'
import { WORK_KINDS, workKindOf, type WorkKind } from '#core/openWork.ts'
import { compareSeverity, type Severity } from '#core/severity.ts'
import { localDay } from '@/components/home/dueDay'
import { plainLine } from '@/components/home/plainLine'

export const WORK_LABELS: Record<WorkKind, string> = {
  patch: 'To patch',
  upstream: 'On upstream',
  undecided: 'Undecided',
}

/** Open finding that still needs work */
export interface WorkFinding {
  id: number
  kind: WorkKind
  vulnId: string
  imageRef: string
  severity: Severity
  kev: boolean
  exposure: Exposure | null
  dueDay: string | null // YYYY-MM-DD, local day of the expiry of the plan
  text: string // patch action or awaited release, empty for undecided findings
  since: string // ISO timestamp of the plan, first sighting for undecided findings
}

export interface WorkOptions {
  actions: ReadonlyMap<number, string> // patch action per decision
  showKev: boolean // false hides KEV listings, without a KEV source
}

/**
 * Returns what has to happen for a finding in words.
 * @param {FindingView} finding - Finding
 * @param {WorkKind} kind - Why it needs work
 * @param {ReadonlyMap<number, string>} actions - Patch action per decision
 * @returns {string} - Action, awaited release, else the reason of the decision
 */
const textOf = (
  finding: FindingView,
  kind: WorkKind,
  actions: ReadonlyMap<number, string>,
): string => {
  const { decision } = finding

  if (decision === null || kind === 'undecided') {
    return ''
  }

  return plainLine(
    (kind === 'patch' ? actions.get(decision.id) : decision.waitingFor) ?? decision.reason,
  )
}

/**
 * Picks the open findings that still need work.
 * @param {readonly FindingView[]} findings - Findings, resolved ones may be included
 * @param {WorkOptions} options - Patch actions and whether KEV listings show
 * @returns {WorkFinding[]} - Findings in input order
 */
export const workFindings = (
  findings: readonly FindingView[],
  { actions, showKev }: WorkOptions,
): WorkFinding[] =>
  findings.flatMap((finding) => {
    const kind =
      finding.resolvedAt === null ? workKindOf(finding.decision, finding.effective) : null

    if (kind === null) {
      return []
    }

    const plan = kind === 'undecided' ? null : finding.decision
    const expiresAt = plan?.expiresAt ?? null

    return [
      {
        id: finding.id,
        kind,
        vulnId: finding.vulnId,
        imageRef: finding.imageRef,
        severity: finding.severity,
        kev: showKev && finding.kev,
        exposure: finding.exposure,
        dueDay: expiresAt === null ? null : localDay(new Date(expiresAt)),
        text: textOf(finding, kind, actions),
        since: plan?.createdAt ?? finding.firstSeen,
      },
    ]
  })

/**
 * Compares two optional days, the missing one last.
 * @param {string | null} a - First day
 * @param {string | null} b - Second day
 * @returns {number} - Negative when a sorts before b
 */
export const compareDays = (a: string | null, b: string | null): number =>
  Number(a === null) - Number(b === null) || (a ?? '').localeCompare(b ?? '')

/** Fields that decide how urgent a finding or a row is */
export interface Urgency {
  kev: boolean
  exposure: Exposure | null
  severity: Severity
  dueDay: string | null
}

/**
 * Compares two findings or rows, the most urgent first: KEV, exposure, severity, due day.
 * @param {Urgency} a - First one
 * @param {Urgency} b - Second one
 * @returns {number} - Negative when a sorts before b
 */
export const compareUrgency = (a: Urgency, b: Urgency): number =>
  Number(b.kev) - Number(a.kev) ||
  compareExposure(a.exposure, b.exposure) ||
  compareSeverity(a.severity, b.severity) ||
  compareDays(a.dueDay, b.dueDay)

/**
 * Counts findings per kind.
 * @param {readonly Pick<WorkFinding, 'kind'>[]} findings - Findings
 * @returns {Record<WorkKind, number>} - Findings per kind
 */
export const countByKind = (
  findings: readonly Pick<WorkFinding, 'kind'>[],
): Record<WorkKind, number> => {
  const counts: Record<WorkKind, number> = { patch: 0, upstream: 0, undecided: 0 }

  for (const finding of findings) {
    counts[finding.kind] += 1
  }

  return counts
}

/**
 * Returns the total of all kinds.
 * @param {Record<WorkKind, number>} counts - Findings per kind
 * @returns {number} - Findings
 */
export const kindTotal = (counts: Record<WorkKind, number>): number =>
  WORK_KINDS.reduce((sum, kind) => sum + counts[kind], 0)
