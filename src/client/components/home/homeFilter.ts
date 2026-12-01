import type { LocationQuery } from 'vue-router'

import { EXPOSURE_FILTERS } from '#core/exposure.ts'
import { DUE_BUCKETS, dueBucket, type DueBucket } from '@/components/home/dueBucket'
import type { WorkFinding } from '@/components/home/workFinding'
import { GRID_ROWS, inCell, type CellFilter, type GridRow } from '@/components/home/workGrid'
import { FILTER_QUERY } from '@/router/findingFilterQuery'
import { readQueryParam } from '@/router/queryParam'

export const DUE_QUERY = 'due' // bucket of the due columns the lists are filtered to

export interface HomeFilter {
  cell: CellFilter | null
  due: DueBucket | null
}

/**
 * Returns the severity param of a grid row.
 * @param {GridRow} row - Row
 * @returns {string} - Such as "high" or "low,unknown"
 */
const rowParam = (row: GridRow): string =>
  row.severities.map((severity) => severity.toLowerCase()).join(',')

/**
 * Reads the filter from the route query, unknown values count as not set.
 * @param {LocationQuery} query - Route query
 * @param {boolean} showExposure - Whether the grid has exposure columns
 * @returns {HomeFilter} - Filter
 */
export const readHomeFilter = (query: LocationQuery, showExposure: boolean): HomeFilter => {
  const severity = readQueryParam(query, FILTER_QUERY.severity)
  const exposureParam = readQueryParam(query, FILTER_QUERY.exposure)
  const dueParam = readQueryParam(query, DUE_QUERY)
  const row = GRID_ROWS.find((candidate) => rowParam(candidate) === severity)
  const exposure = showExposure
    ? EXPOSURE_FILTERS.find((candidate) => candidate === exposureParam)
    : null

  return {
    cell: row && exposure !== undefined ? { row, exposure } : null,
    due: DUE_BUCKETS.find((bucket) => bucket === dueParam) ?? null,
  }
}

/**
 * Returns the query params of a cell filter.
 * @param {CellFilter | null} cell - Cell, null clears it
 * @returns {Record<string, string | null>} - Value per param
 */
export const cellParams = (cell: CellFilter | null): Record<string, string | null> => ({
  [FILTER_QUERY.severity]: cell === null ? null : rowParam(cell.row),
  [FILTER_QUERY.exposure]: cell?.exposure ?? null,
})

/**
 * Returns whether two cell filters mean the same cell.
 * @param {CellFilter | null} a - First cell
 * @param {CellFilter | null} b - Second cell
 * @returns {boolean} - True for the same severity row and exposure
 */
export const sameCell = (a: CellFilter | null, b: CellFilter | null): boolean =>
  a?.row.key === b?.row.key && a?.exposure === b?.exposure

/**
 * Returns the findings a filter leaves.
 * @param {readonly WorkFinding[]} findings - Findings
 * @param {HomeFilter} filter - Filter
 * @param {string} today - Today as YYYY-MM-DD
 * @returns {WorkFinding[]} - Matching findings
 */
export const filterWork = (
  findings: readonly WorkFinding[],
  { cell, due }: HomeFilter,
  today: string,
): WorkFinding[] =>
  findings.filter(
    (finding) =>
      (cell === null || inCell(finding, cell)) &&
      (due === null || dueBucket(finding.dueDay, today) === due),
  )

/**
 * Returns whether a filter is set.
 * @param {HomeFilter} filter - Filter
 * @returns {boolean} - True when the lists are filtered
 */
export const isFiltered = (filter: HomeFilter): boolean =>
  filter.cell !== null || filter.due !== null
