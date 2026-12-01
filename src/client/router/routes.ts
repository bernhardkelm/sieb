import type { RouteRecordRaw } from 'vue-router'

import { legacyFindingLink } from '@/router/legacyFindingLink'
import { CHECK_PARAM, HOME_ROUTE, PROPOSAL_PARAM, ROUTE_NAMES } from '@/router/routeNames'

declare module 'vue-router' {
  interface RouteMeta {
    title?: string
    shortTitle?: string // in the top bar of narrow screens, where the title does not fit
  }
}

export const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: ROUTE_NAMES.HOME,
    component: () => import('@/views/HomeView.vue'),
    meta: { title: 'Home' },
  },
  {
    path: '/inbox',
    name: ROUTE_NAMES.INBOX,
    component: () => import('@/views/InboxView.vue'),
    meta: { title: 'Inbox' },
    beforeEnter: legacyFindingLink,
    children: [
      {
        path: `proposals/:${PROPOSAL_PARAM}(\\d+)`,
        name: ROUTE_NAMES.INBOX_PROPOSAL,
        component: () => import('@/components/proposals/ProposalReview.vue'),
        props: (route) => ({ proposalId: Number(route.params[PROPOSAL_PARAM]) }),
      },
      {
        path: 'proposals/:pathMatch(.*)*',
        redirect: { name: ROUTE_NAMES.INBOX, params: {} },
      },
    ],
  },
  {
    path: '/triage',
    name: ROUTE_NAMES.TRIAGE,
    component: () => import('@/views/TriageView.vue'),
    meta: { title: 'Triage' },
  },
  {
    path: '/images',
    name: ROUTE_NAMES.IMAGES,
    component: () => import('@/views/ImagesView.vue'),
    meta: { title: 'By image' },
  },
  {
    path: '/cves',
    name: ROUTE_NAMES.CVES,
    component: () => import('@/views/CvesView.vue'),
    meta: { title: 'By CVE' },
  },
  {
    path: '/decisions',
    name: ROUTE_NAMES.DECISIONS,
    component: () => import('@/views/DecisionsView.vue'),
    meta: { title: 'Decisions' },
  },
  {
    path: '/checks',
    name: ROUTE_NAMES.CHECKS,
    component: () => import('@/views/ChecksView.vue'),
    meta: { title: 'Checks' },
    children: [
      {
        path: `:${CHECK_PARAM}(\\d+)`,
        name: ROUTE_NAMES.CHECK,
        component: () => import('@/components/checks/CheckPanel.vue'),
        props: (route) => ({ checkId: Number(route.params[CHECK_PARAM]) }),
      },
      {
        path: ':pathMatch(.*)+',
        redirect: { name: ROUTE_NAMES.CHECKS, params: {} },
      },
    ],
  },
  {
    path: '/check-settings',
    name: ROUTE_NAMES.CHECK_SETTINGS,
    component: () => import('@/views/CheckSettingsView.vue'),
    meta: { title: 'Auto-check settings', shortTitle: 'Auto-check' },
  },
  {
    path: '/access',
    name: ROUTE_NAMES.ACCESS,
    component: () => import('@/views/AccessView.vue'),
    meta: { title: 'Access' },
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: { name: HOME_ROUTE, params: {} },
  },
]
