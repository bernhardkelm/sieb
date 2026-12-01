<script setup lang="ts">
import { computed } from 'vue'

import SectionHeading from '@/components/common/SectionHeading.vue'
import UpstreamRow from '@/components/home/UpstreamRow.vue'
import type { WaitingEntry } from '@/components/home/waitingList'
import { countOf, formatCount } from '@/format/count'

const props = defineProps<{
  entries: WaitingEntry[]
  /** Upstream findings listed in To do, their review being due */
  inTodo: number
  /** Today as YYYY-MM-DD */
  today: string
  filtered: boolean
}>()

const summary = computed(() => {
  const waiting = props.entries.reduce((sum, entry) => sum + entry.findings, 0)
  const text = `${countOf(waiting, 'finding')} waiting`

  return props.inTodo > 0 ? `${text}, ${formatCount(props.inTodo)} in To do` : text
})
</script>

<template>
  <section class="home-section" aria-labelledby="home-upstream">
    <SectionHeading
      id="home-upstream"
      :level="2"
      :count="entries.length > 0 || inTodo > 0 ? summary : null"
    >
      On upstream
    </SectionHeading>
    <ul v-if="entries.length > 0" class="rows quiet">
      <li v-for="entry in entries" :key="entry.imageRef">
        <UpstreamRow :entry="entry" :today="today" />
      </li>
    </ul>
    <p v-else class="empty">
      {{ filtered ? 'No wait matches the filter.' : 'Nothing waits for an upstream release.' }}
    </p>
  </section>
</template>

<style scoped src="@/components/home/homeList.css"></style>

<style scoped>
.quiet {
  background: transparent;
}
</style>
