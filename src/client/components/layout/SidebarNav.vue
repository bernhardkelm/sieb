<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

import KeyHint from '@/components/common/KeyHint.vue'
import AppIcon from '@/components/icons/AppIcon.vue'
import NavBadge from '@/components/layout/NavBadge.vue'
import { NAV_ICONS } from '@/components/layout/navIcons'
import { useFeatures } from '@/composables/useFeatures'
import { useNow } from '@/composables/useNow'
import { pauseText } from '@/format/checkPauseText'
import { navItemsFor, type NavItem } from '@/router/navItems'
import { useChecksStore } from '@/stores/checksStore'
import { useInboxStore } from '@/stores/inboxStore'

const inbox = useInboxStore()
const checks = useChecksStore()

const now = useNow()

const features = useFeatures()

const navItems = computed(() => navItemsFor(features.value))

/**
 * Returns the count a nav item shows next to its label.
 * @param {NavItem} item - Nav item
 * @returns {number} - Open Inbox items or open checks, 0 hides the badge
 */
const badgeOf = (item: NavItem): number => {
  if (item.badge === 'inbox') {
    return inbox.counts.total
  }

  return item.badge === 'checks' ? checks.open.length : 0
}

/**
 * Returns why the work a nav item counts is paused.
 * @param {NavItem} item - Nav item
 * @returns {string | null} - Pause of the checks, null for every other item and without a pause
 */
const pausedOf = (item: NavItem): string | null =>
  item.badge === 'checks' && checks.pause !== null ? pauseText(checks.pause, now.value) : null
</script>

<template>
  <nav aria-label="Views">
    <ul class="nav">
      <li v-for="item in navItems" :key="item.name">
        <RouterLink class="link" :to="{ name: item.name }" :aria-keyshortcuts="item.shortcut">
          <span class="label" :class="{ replaced: item.shortLabel }">{{ item.label }}</span>
          <span v-if="item.shortLabel" class="short-label" aria-hidden="true">
            {{ item.shortLabel }}
          </span>
          <span class="glyph">
            <AppIcon class="icon" :name="NAV_ICONS[item.icon]" />
            <NavBadge
              v-if="badgeOf(item) > 0 || pausedOf(item) !== null"
              class="badge"
              :count="badgeOf(item)"
              :paused="pausedOf(item)"
            />
          </span>
          <KeyHint class="shortcut" decorative :keys="[item.shortcut]" />
        </RouterLink>
      </li>
    </ul>
  </nav>
</template>

<style scoped>
.nav {
  display: flex;
  flex-direction: column;
  gap: var(--space-0-5);
  margin: 0;
  padding: 0;
  list-style: none;
}

.link {
  display: flex;
  align-items: center;
  height: var(--control-height);
  padding: 0 var(--space-2);
  border-radius: var(--radius);
  color: var(--color-text-muted);
  font-weight: var(--font-weight-medium);
  text-decoration: none;
}

.link:hover {
  background: var(--color-hover);
  color: var(--color-text);
}

.link.router-link-active {
  background: var(--color-selected);
  color: var(--color-text);
}

/* the badge follows the label on the sidebar and sits on the icon in the bottom navigation */
.glyph {
  display: contents;
}

.icon,
.short-label {
  display: none;
}

.label {
  margin-right: auto;
}

.badge {
  margin-right: var(--space-2);
}
</style>

<style scoped src="@/components/layout/sidebarBottomNav.css"></style>
