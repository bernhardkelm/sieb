import type { HomeResponse } from '#core/homeApiTypes.ts'
import { apiRequest } from '@/api/apiRequest'

export const HOME_URL = '/api/home'

/**
 * Fetches the patch actions of the planned fixes.
 * @returns {Promise<HomeResponse>} - Actions per decision
 */
export const fetchHome = (): Promise<HomeResponse> => apiRequest(HOME_URL)
