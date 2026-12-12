<template>
  <div v-if="entries.length > 0" data-testid="slash-panel" class="bg-base-200 border-base-300 rounded-box absolute inset-x-3 bottom-full z-20 mb-1 max-h-56 overflow-y-auto border shadow-lg scrollbar-thin" role="listbox" :aria-label="label">
    <button
      v-for="(entry, index) in entries"
      :key="`${entry.kind}:${entry.name}`"
      type="button"
      role="option"
      :data-testid="`slash-option-${entry.name.slice(1)}`"
      :aria-selected="index === activeIndex"
      class="slash-row gap-x-2 px-3 py-1.5 text-left"
      :class="index === activeIndex ? 'bg-primary/20' : ''"
      @mousedown.prevent
      @mouseenter="emit('hover', index)"
      @click="emit('select', index)"
    >
      <span class="slash-row-name font-mono text-xs" :class="entry.kind === 'builtin' ? 'text-primary' : entry.kind === 'skill' ? 'text-accent' : 'text-secondary'">{{ entry.name }}</span>
      <span class="slash-row-label text-base-content/60 text-xs">{{ entry.label }}</span>
      <span v-if="slashSource(entry)" class="text-base-content/40 text-xs uppercase" :data-testid="`slash-source-${entry.name.slice(1)}`">{{ slashSource(entry) }}</span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { slashSource, type SlashEntry } from '@/config/slashCommands';

defineProps<{
  entries: SlashEntry[];
  activeIndex: number;
  /** The listbox's accessible name. */
  label: string;
}>();

const emit = defineEmits<{
  select: [index: number];
  hover: [index: number];
}>();
</script>

<style scoped>
/*
 * A grid, not a flex row: the name column is sized by its own content, so a
 * long name such as `/ui-ux-pro-max` gets the width it needs instead of being
 * squeezed by the description beside it. The description takes what is left and
 * truncates, which is why its column is `minmax(0, 1fr)` — a bare `1fr` refuses
 * to go below its content and would push the name out of the panel.
 */
.slash-row {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr) max-content;
  align-items: baseline;
  width: 100%;
}

.slash-row-name {
  /* A viewport cap, not a percentage: a percentage here would resolve against
     the very column it is sizing, and a name longer than the cap still ends in
     an ellipsis rather than pushing the description out of the panel. */
  max-width: 40vw;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.slash-row-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
