<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

import { UNKNOWN_EXPOSURE } from '#core/exposure.ts'
import ExposureChip from '@/components/chips/ExposureChip.vue'
import KevChip from '@/components/chips/KevChip.vue'
import SeverityChip from '@/components/chips/SeverityChip.vue'
import ImageName from '@/components/common/ImageName.vue'
import DueDay from '@/components/home/DueDay.vue'
import type { TodoEntry, TodoKind } from '@/components/home/todoEntry'
import AppIcon from '@/components/icons/AppIcon.vue'
import type { IconName } from '@/components/icons/iconPaths'
import { countOf } from '@/format/count'

const props = defineProps<{
  entry: TodoEntry
  /** Today as YYYY-MM-DD */
  today: string
  showExposure: boolean
}>()

const KINDS: Record<TodoKind, { label: string; icon: IconName }> = {
  patch: { label: 'Patch', icon: 'patch' },
  review: { label: 'Review', icon: 'clock' },
  undecided: { label: 'Triage', icon: 'triage' },
  inbox: { label: 'Inbox', icon: 'inbox' },
  check: { label: 'Check', icon: 'auto-check' },
}

const kind = computed(() => KINDS[props.entry.kind])
const findingsText = computed(() => {
  const { findings, totalFindings } = props.entry

  return findings === totalFindings
    ? countOf(findings, 'finding')
    : `${findings} of ${countOf(totalFindings, 'finding')}`
})
</script>

<template>
  <RouterLink class="todo-row" :to="entry.to">
    <span class="kind"><AppIcon :name="kind.icon" class="icon" />{{ kind.label }}</span>
    <span class="subject">
      <span class="name">
        <ImageName v-if="entry.imageRef" :image-ref="entry.imageRef" />
        <template v-else>{{ entry.subject }}</template>
      </span>
      <SeverityChip v-if="entry.severity" :severity="entry.severity" />
      <KevChip v-if="entry.kev" />
      <ExposureChip
        v-if="showExposure && entry.exposure && entry.exposure !== UNKNOWN_EXPOSURE"
        :exposure="entry.exposure"
      />
    </span>
    <span class="what">
      <span class="clamp">{{ entry.what }}</span>
      <span v-if="entry.note" class="inbox-note">{{ entry.note }}</span>
    </span>
    <span class="due">
      <DueDay
        v-if="entry.dueDay"
        :day="entry.dueDay"
        :today="today"
        :calm="entry.kind === 'review'"
      />
    </span>
    <span class="findings muted">{{ entry.totalFindings > 0 ? findingsText : '' }}</span>
  </RouterLink>
</template>

<style scoped>
.todo-row {
  display: grid;
  grid-template-columns: var(--home-kind-width) minmax(0, 1fr) max-content;
  grid-template-areas:
    'kind subject due'
    'kind what findings';
  gap: var(--space-0-5) var(--space-3);
  padding: var(--space-2) var(--space-3);
  color: var(--color-text);
  text-decoration: none;
}

.todo-row:hover {
  background: var(--color-hover);
}

.todo-row:focus-visible {
  outline-offset: calc(var(--border-width-strong) * -1);
}

.kind {
  display: flex;
  grid-area: kind;
  align-items: center;
  align-self: start;
  gap: var(--space-1-5);
  min-height: var(--chip-height);
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.subject {
  display: flex;
  grid-area: subject;
  align-items: center;
  gap: var(--space-1-5);
  min-width: 0;
}

.name {
  min-width: 0;
  font-weight: var(--font-weight-medium);
}

.what {
  grid-area: what;
  min-width: 0;
  color: var(--color-text-muted);
  overflow-wrap: anywhere;
}

.clamp {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}

.inbox-note {
  color: var(--color-claim);
  font-size: var(--font-size-sm);
}

.due {
  grid-area: due;
  text-align: right;
}

.findings {
  grid-area: findings;
  text-align: right;
}

.muted {
  color: var(--color-text-subtle);
  font-size: var(--font-size-sm);
  font-variant-numeric: tabular-nums;
}

@media (max-width: 639px) {
  .todo-row {
    grid-template-columns: minmax(0, 1fr) max-content;
    grid-template-areas:
      'kind due'
      'subject subject'
      'what findings';
  }

  .subject {
    flex-wrap: wrap;
  }
}
</style>
