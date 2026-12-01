<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'

import BaseButton from '@/components/common/BaseButton.vue'
import SectionHeading from '@/components/common/SectionHeading.vue'
import { cappedEntries } from '@/components/home/todoCap'
import { TODO_GROUPS, type TodoEntry, type TodoGroup } from '@/components/home/todoEntry'
import TodoRow from '@/components/home/TodoRow.vue'
import AppIcon from '@/components/icons/AppIcon.vue'
import { countOf } from '@/format/count'

const props = defineProps<{
  /** Ranked, grouped entries follow each other */
  entries: TodoEntry[]
  /** Today as YYYY-MM-DD */
  today: string
  showExposure: boolean
  filtered: boolean
  /** Rows before "Show all", null shows every row */
  limit: number | null
}>()

const GROUP_LABELS: Record<TodoGroup, string> = {
  now: 'Now',
  overdue: 'Overdue',
  week: 'This week',
  later: 'Later',
  undated: 'No date',
}
const ALERT_GROUPS: readonly TodoGroup[] = ['now', 'overdue']

const list = ref<HTMLElement | null>(null)
const toggle = ref<HTMLElement | null>(null)
const expanded = ref(false)

const capped = computed(() =>
  props.limit === null ? props.entries : cappedEntries(props.entries, props.limit),
)
const cuts = computed(() => capped.value.length < props.entries.length)
const shown = computed(() => (expanded.value ? props.entries : capped.value))
const groups = computed(() =>
  TODO_GROUPS.map((group) => ({
    group,
    label: GROUP_LABELS[group],
    total: props.entries.filter((entry) => entry.group === group).length,
    entries: shown.value.filter((entry) => entry.group === group),
  })).filter(({ entries }) => entries.length > 0),
)
const summary = computed(() => {
  const findings = props.entries.reduce((sum, entry) => sum + entry.findings, 0)

  return `${countOf(props.entries.length, 'item')}, ${countOf(findings, 'finding')}`
})

/**
 * Shows or hides the rows past the limit; focus goes to the first new row, or stays on the
 * button, which moves up with the list.
 * @returns {Promise<void>}
 */
const toggleRows = async (): Promise<void> => {
  const firstNew = capped.value.length

  expanded.value = !expanded.value
  await nextTick()

  if (expanded.value) {
    list.value?.querySelectorAll<HTMLElement>('[data-todo-row]')[firstNew]?.focus()
  } else {
    toggle.value?.querySelector('button')?.focus()
    toggle.value?.scrollIntoView({ block: 'nearest' })
  }
}
</script>

<template>
  <section class="home-section" aria-labelledby="home-todo">
    <SectionHeading
      id="home-todo"
      :level="2"
      :count="entries.length > 0 ? summary : null"
      tabindex="-1"
    >
      To do
    </SectionHeading>
    <div v-if="entries.length > 0" id="home-todo-list" ref="list" class="groups">
      <section v-for="{ group, label, total, entries: rows } in groups" :key="group">
        <h3 class="group" :class="{ alert: ALERT_GROUPS.includes(group) }">
          <AppIcon v-if="ALERT_GROUPS.includes(group)" name="alert" class="icon" />
          {{ label }} <span class="count">{{ total }}</span>
        </h3>
        <ul class="rows">
          <li v-for="entry in rows" :key="entry.key">
            <TodoRow data-todo-row :entry="entry" :today="today" :show-exposure="showExposure" />
          </li>
        </ul>
      </section>
    </div>
    <p v-else-if="filtered" class="empty">Nothing to do matches the filter.</p>
    <p v-else class="all-clear">
      <AppIcon name="check" class="done" />
      <span><strong>All clear.</strong> Nothing needs you right now.</span>
    </p>
    <div v-if="cuts" ref="toggle" class="more">
      <BaseButton
        size="touch"
        :aria-expanded="expanded"
        aria-controls="home-todo-list"
        @click="toggleRows"
      >
        {{ expanded ? 'Show less' : `Show all ${entries.length}` }}
      </BaseButton>
    </div>
  </section>
</template>

<style scoped src="@/components/home/homeList.css"></style>

<style scoped>
.groups {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.groups > section {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.group {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
}

.group.alert {
  color: var(--color-danger);
}

.more {
  scroll-margin-bottom: calc(var(--nav-inset) + var(--space-4));
}

.count {
  color: var(--color-text-subtle);
  font-weight: var(--font-weight-regular);
}

.icon {
  --icon-size: var(--space-3);
}

.all-clear {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-4);
  border: var(--border-width) solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
}

.done {
  color: var(--color-success);
}
</style>
