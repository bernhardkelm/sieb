<script setup lang="ts">
import CheckRef from '@/components/checks/CheckRef.vue'
import CalloutBox from '@/components/common/CalloutBox.vue'
import { useProposalRecheckNote } from '@/composables/useProposalRecheckNote'

const props = defineProps<{
  proposalId: number
}>()

const check = useProposalRecheckNote(() => props.proposalId)
</script>

<template>
  <CalloutBox v-if="check" as="p" class="recheck-note" role="status">
    Being re-checked with a stronger model or more effort (<CheckRef :check-id="check.id" />,
    {{ check.state }}). Its proposal replaces this one unless you decide before.
  </CalloutBox>
</template>
