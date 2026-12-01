<script setup lang="ts">
defineProps<{
  caption: string
  /** Column headings, the first one above the row headings */
  head: string[]
  /** Cells per row, the first one is the row heading */
  rows: (string | number)[][]
}>()
</script>

<template>
  <div class="visually-hidden">
    <table>
      <caption>
        {{ caption }}
      </caption>
      <thead>
        <tr>
          <th v-for="label in head" :key="label" scope="col">{{ label }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="[label, ...cells] in rows" :key="label">
          <th scope="row">{{ label }}</th>
          <td v-for="(cell, index) in cells" :key="index">{{ cell }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
