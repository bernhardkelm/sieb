import { computed, type ComputedRef } from 'vue'

import { latestChecksByFinding } from '@/components/checks/checkLookup'
import { filterWork, type HomeFilter } from '@/components/home/homeFilter'
import { homeInbox } from '@/components/home/homeInbox'
import { homeSummary } from '@/components/home/homeSummary'
import { failedCheckTasks, inboxTasks } from '@/components/home/homeTasks'
import { localDay } from '@/components/home/dueDay'
import { resolvedEntries, type ResolvedEntry } from '@/components/home/resolvedList'
import type { TodoEntry } from '@/components/home/todoEntry'
import { todoEntries } from '@/components/home/todoList'
import { upstreamSplit, waitingEntries, type WaitingEntry } from '@/components/home/waitingList'
import { workFindings, type WorkFinding } from '@/components/home/workFinding'
import { useNow } from '@/composables/useNow'
import { useChecksStore } from '@/stores/checksStore'
import { useFindingsStore } from '@/stores/findingsStore'
import { useHomeStore } from '@/stores/homeStore'
import { useInboxStore } from '@/stores/inboxStore'
import { useLabelsStore } from '@/stores/labelsStore'

export interface HomeWork {
  today: ComputedRef<string>
  work: ComputedRef<WorkFinding[]>
  todo: ComputedRef<TodoEntry[]>
  waiting: ComputedRef<WaitingEntry[]>
  reviewsDue: ComputedRef<number>
  resolved: ComputedRef<ResolvedEntry[]>
  summary: ComputedRef<string>
}

const NO_FILTER: HomeFilter = { cell: null, due: null }

/**
 * Derives everything the Home view lists from the findings, the Inbox and the checks.
 * @param {() => HomeFilter} filter - Filter of the lists
 * @returns {HomeWork} - Today, open work, lists and the summary line
 */
export const useHomeWork = (filter: () => HomeFilter): HomeWork => {
  const findings = useFindingsStore()
  const labels = useLabelsStore()
  const home = useHomeStore()
  const inbox = useInboxStore()
  const checks = useChecksStore()
  const now = useNow()

  const today = computed(() => localDay(now.value))
  const work = computed(() =>
    workFindings(findings.items, { actions: home.actionByDecision, showKev: labels.showKev }),
  )
  const facts = computed(() =>
    homeInbox({
      items: inbox.items,
      findings: findings.items,
      work: work.value,
      today: today.value,
      showKev: labels.showKev,
    }),
  )
  const failedChecks = computed(() =>
    checks.enabled
      ? failedCheckTasks({
          latest: [...latestChecksByFinding(checks.response).values()],
          findings: findings.items,
          proposals: facts.value.proposals,
          now: now.value,
        })
      : [],
  )
  const tasks = computed(() => [...inboxTasks(facts.value.uncovered), ...failedChecks.value])

  /**
   * Builds the to-do list under a filter.
   * @param {HomeFilter} applied - Filter
   * @param {readonly WorkFinding[]} matching - Findings it leaves
   * @returns {TodoEntry[]} - Entries
   */
  const entries = (applied: HomeFilter, matching: readonly WorkFinding[]): TodoEntry[] =>
    todoEntries({
      work: work.value,
      matching,
      tasks: tasks.value,
      inbox: facts.value,
      filter: applied,
      today: today.value,
    })

  const matching = computed(() => filterWork(work.value, filter(), today.value))
  const todo = computed(() => entries(filter(), matching.value))

  return {
    today,
    work,
    todo,
    waiting: computed(() => waitingEntries(matching.value, today.value)),
    reviewsDue: computed(() => upstreamSplit(matching.value, today.value).inTodo),
    resolved: computed(() => resolvedEntries(findings.items, now.value)),
    summary: computed(() =>
      homeSummary(
        work.value.length,
        entries(NO_FILTER, work.value),
        upstreamSplit(work.value, today.value).waiting,
      ),
    ),
  }
}
