import type { CheckUsageOverview } from '#core/checkUsage/overview.ts'
import { apiRequest } from '@/api/apiRequest'
import { CHECKS_URL } from '@/api/checksApi'
import { queryString } from '@/api/queryString'

/**
 * Fetches the usage overview of the checks of all users.
 * @param {string} timeZone - IANA time zone of the calendar days
 * @returns {Promise<CheckUsageOverview>} - Overview
 */
export const fetchCheckUsage = (timeZone: string): Promise<CheckUsageOverview> =>
  apiRequest(`${CHECKS_URL}/usage${queryString({ timeZone })}`)
