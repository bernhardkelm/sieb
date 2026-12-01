<script setup lang="ts">
import { computed } from 'vue'

import { WORK_KINDS } from '#core/openWork.ts'
import HintTooltip from '@/components/common/HintTooltip.vue'
import type { DueBucket, DueColumn } from '@/components/home/dueBucket'
import { kindTotal } from '@/components/home/workFinding'
import AppIcon from '@/components/icons/AppIcon.vue'
import { formatCount } from '@/format/count'

const props = defineProps<{
  column: DueColumn
  /** Findings of the highest column */
  max: number
  /** Column the lists are filtered to */
  selected: DueBucket | null
}>()

const emit = defineEmits<{ toggle: [] }>()

const total = computed(() => kindTotal(props.column))
const pressed = computed(() => props.selected === props.column.bucket)
const overdue = computed(() => props.column.bucket === 'overdue' && total.value > 0)
const text = computed(() => {
  const { label, patch, upstream, undecided } = props.column
  const base = `${label}: ${patch} to patch, ${upstream} with an upstream review`

  return undecided > 0 ? `${base}, ${undecided} undecided` : base
})
const segments = computed(() =>
  WORK_KINDS.map((kind) => ({ kind, value: props.column[kind] })).filter(({ value }) => value > 0),
)
const buttonAttrs = computed(() =>
  total.value > 0
    ? {
        type: 'button',
        'aria-pressed': pressed.value,
        'aria-label': text.value,
        onClick: () => emit('toggle'),
      }
    : {},
)
</script>

<template>
  <HintTooltip :text="text">
    <component
      :is="total > 0 ? 'button' : 'div'"
      class="due-column"
      :class="{ pressed, dimmed: selected !== null && !pressed }"
      v-bind="buttonAttrs"
    >
      <span class="track">
        <span v-if="total > 0" class="cap" :class="{ overdue }">
          <AppIcon v-if="overdue" name="alert" class="icon" />{{ formatCount(total) }}
        </span>
        <span
          v-if="total > 0"
          class="bar"
          :style="{ height: `calc((100% - var(--space-5)) * ${total / max})` }"
        >
          <span
            v-for="segment in segments"
            :key="segment.kind"
            class="segment"
            :class="segment.kind"
            :style="{ flexGrow: segment.value }"
          />
        </span>
      </span>
      <span class="label" :class="{ overdue }">{{ column.label }}</span>
    </component>
  </HintTooltip>
</template>

<style scoped src="@/components/home/workColors.css"></style>

<style scoped>
.due-column {
  display: flex;
  flex: 1 1 0;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  transition: opacity var(--duration-fast) var(--ease);
}

button.due-column:hover,
.pressed {
  background: var(--color-hover);
}

.dimmed {
  opacity: var(--opacity-disabled);
}

.track {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  border-bottom: var(--border-width) solid var(--color-border-strong);
}

.cap {
  display: inline-flex;
  align-items: center;
  gap: var(--space-0-5);
  height: var(--space-5);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  font-variant-numeric: tabular-nums;
}

.icon {
  --icon-size: var(--space-3);
}

.bar {
  display: flex;
  flex-direction: column-reverse;
  gap: var(--mark-gap);
  width: 60%;
  max-width: var(--home-column-width);
  min-height: var(--border-width-strong);
  overflow: hidden;
  border-radius: var(--radius-sm) var(--radius-sm) 0 0;
}

.segment {
  flex-basis: 0;
  min-height: var(--border-width-strong);
  background: var(--work-color);
  forced-color-adjust: none;
}

.label {
  min-height: calc(2 * var(--line-height-tight) * 1em);
  color: var(--color-text-muted);
  font-size: var(--font-size-xs);
  line-height: var(--line-height-tight);
  text-align: center;
}

.overdue {
  color: var(--color-danger);
}

.label.overdue {
  font-weight: var(--font-weight-medium);
}
</style>
