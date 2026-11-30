<script setup lang="ts">
import { computed } from 'vue'

import type { CheckView } from '#core/check.ts'
import HintTooltip from '@/components/common/HintTooltip.vue'
import { checkReturnsTexts } from '@/format/checkReturnsText'

const props = defineProps<{
  check: CheckView
}>()

const times = computed(() => props.check.limitReturns + props.check.workerReturns)
const text = computed(() => checkReturnsTexts(props.check).join('; '))
</script>

<template>
  <template v-if="times > 0">
    <HintTooltip :text="text">
      <span aria-hidden="true">returned {{ times }}×</span>
    </HintTooltip>
    <span class="visually-hidden">{{ text }}</span>
    ·
  </template>
</template>
