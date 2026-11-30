<script setup lang="ts">
import { RouterLink } from 'vue-router'

import { useCheckRoute } from '@/composables/useCheckRoute'
import { useChecksStore } from '@/stores/checksStore'

withDefaults(
  defineProps<{
    checkId: number
    /** Whether sieb still holds the check, else its name shows without a link */
    stored?: boolean
  }>(),
  { stored: true },
)

const checks = useChecksStore()
const checkRoute = useCheckRoute()
</script>

<template>
  <RouterLink v-if="stored && checks.enabled" :to="checkRoute(checkId)"
    ><slot>#{{ checkId }}</slot></RouterLink
  ><slot v-else>#{{ checkId }}</slot>
</template>
