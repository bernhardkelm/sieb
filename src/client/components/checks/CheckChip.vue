<script setup lang="ts">
import { computed } from 'vue'

import type { CheckView } from '#core/check.ts'
import BaseChip from '@/components/chips/BaseChip.vue'
import { CHECK_STATE_LOOKS } from '@/components/chips/chipTones'
import HintTooltip from '@/components/common/HintTooltip.vue'
import StatusDot from '@/components/common/StatusDot.vue'
import { useCheckRoute } from '@/composables/useCheckRoute'
import { useSecondClock } from '@/composables/useSecondClock'
import { checkChipHint, checkChipLabel } from '@/format/checkText'

const props = withDefaults(
  defineProps<{
    check: CheckView
    /** In the Tab order with its tooltip, list rows leave it out since the row is the option */
    focusable?: boolean
    /** Links the detail view of the check, off inside that view */
    link?: boolean
  }>(),
  { focusable: false, link: true },
)

const now = useSecondClock()
const checkRoute = useCheckRoute()
const label = computed(() => checkChipLabel(props.check, now.value))
const to = computed(() => (props.link ? checkRoute(props.check.id) : null))

/**
 * Keeps a click on the link from selecting the row behind it.
 * @param {MouseEvent} event - Click
 * @returns {void}
 */
const onClick = (event: MouseEvent): void => {
  if (to.value !== null) {
    event.stopPropagation()
  }
}
</script>

<template>
  <span class="check-chip-host">
    <HintTooltip :text="checkChipHint(check)">
      <BaseChip
        class="check-chip"
        v-bind="to && !focusable ? { tabindex: -1 } : {}"
        :tone="CHECK_STATE_LOOKS[check.state].tone"
        :variant="CHECK_STATE_LOOKS[check.state].variant"
        :to="to"
        :focusable="focusable"
        :data-check-state="check.state"
        @click="onClick"
      >
        <StatusDot v-if="check.state === 'running'" tone="claim" />
        {{ label }}
      </BaseChip>
    </HintTooltip>
  </span>
</template>

<style scoped>
.check-chip-host {
  display: inline-flex;
  vertical-align: middle;
}
</style>
