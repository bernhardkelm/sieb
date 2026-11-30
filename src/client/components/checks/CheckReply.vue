<script setup lang="ts">
import SectionHeading from '@/components/common/SectionHeading.vue'

defineProps<{
  /** Claude's final reply, untrusted plain text */
  reply: string
}>()
</script>

<template>
  <section class="section" aria-labelledby="check-reply">
    <SectionHeading id="check-reply">Claude's reply</SectionHeading>
    <!-- text interpolation only, the reply is untrusted and never rendered as HTML -->
    <pre class="text">{{ reply }}</pre>
  </section>
</template>

<style scoped src="@/components/layout/panelSection.css"></style>

<style scoped>
.text {
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border: var(--border-width) solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-page);
  color: var(--color-text);
  font-family: var(--font-mono);
  font-size: var(--font-size-xs);
  line-height: var(--line-height-body);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
