import {
  EXPOSURES,
  matchesExposureFilter,
  UNKNOWN_EXPOSURE,
  type ExposureFilter,
} from '#core/exposure.ts'
import type { Severity } from '#core/severity.ts'
import type { WorkFinding } from '@/components/home/workFinding'

export interface GridRow {
  key: string
  label: string
  severities: readonly Severity[]
}

export const GRID_ROWS: readonly GridRow[] = [
  { key: 'critical', label: 'Critical', severities: ['Critical'] },
  { key: 'high', label: 'High', severities: ['High'] },
  { key: 'medium', label: 'Medium', severities: ['Medium'] },
  { key: 'low', label: 'Low / Unknown', severities: ['Low', 'Unknown'] },
]

/** Severity row in an exposure column, null is the single column without exposure labels */
export interface CellFilter {
  row: GridRow
  exposure: ExposureFilter | null
}

export interface GridCell extends CellFilter {
  count: number
  kev: boolean
  step: number // risk from 1 to RISK_STEPS, 0 for an empty cell
}

export const RISK_STEPS = 5

/**
 * Returns the columns of the grid, most exposed first.
 * @param {readonly Pick<WorkFinding, 'exposure'>[]} findings - Findings
 * @param {boolean} showExposure - Whether any open finding has an exposure label
 * @returns {(ExposureFilter | null)[]} - Exposures, unknown only when present, null without labels
 */
export const gridColumns = (
  findings: readonly Pick<WorkFinding, 'exposure'>[],
  showExposure: boolean,
): (ExposureFilter | null)[] => {
  if (!showExposure) {
    return [null]
  }

  const unknown = findings.some(({ exposure }) => exposure === null)

  return EXPOSURES.flatMap((exposure) =>
    exposure === 'internal' && unknown ? [UNKNOWN_EXPOSURE, exposure] : [exposure],
  )
}

/**
 * Returns whether a finding lies in a cell.
 * @param {Pick<WorkFinding, 'severity' | 'exposure'>} finding - Finding
 * @param {CellFilter} cell - Cell
 * @returns {boolean} - True on a match
 */
export const inCell = (
  finding: Pick<WorkFinding, 'severity' | 'exposure'>,
  { row, exposure }: CellFilter,
): boolean =>
  row.severities.includes(finding.severity) &&
  matchesExposureFilter(exposure === null ? [] : [exposure], finding.exposure)

/**
 * Returns the risk step of a cell, one step down per severity row and per exposure tier.
 * @param {number} rowIndex - 0 for the most severe row
 * @param {number} columnIndex - 0 for the most exposed column
 * @returns {number} - From 1 to RISK_STEPS
 */
export const riskStep = (rowIndex: number, columnIndex: number): number =>
  Math.max(1, RISK_STEPS - rowIndex - columnIndex)

/**
 * Counts the findings per severity row and exposure column.
 * @param {readonly WorkFinding[]} findings - Findings
 * @param {boolean} showExposure - Whether any open finding has an exposure label
 * @returns {GridCell[][]} - Rows of cells, most severe and most exposed first
 */
export const workGrid = (findings: readonly WorkFinding[], showExposure: boolean): GridCell[][] => {
  const columns = gridColumns(findings, showExposure)

  return GRID_ROWS.map((row, rowIndex) =>
    columns.map((exposure, columnIndex) => {
      const inside = findings.filter((finding) => inCell(finding, { row, exposure }))

      return {
        row,
        exposure,
        count: inside.length,
        kev: inside.some(({ kev }) => kev),
        step: inside.length === 0 ? 0 : riskStep(rowIndex, columnIndex),
      }
    }),
  )
}
