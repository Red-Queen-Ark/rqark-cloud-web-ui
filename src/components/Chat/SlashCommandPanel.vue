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

  label: string;
}>();

const emit = defineEmits<{
  select: [index: number];
  hover: [index: number];
}>();
</script>

<style scoped>
.slash-row {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr) max-content;
  align-items: baseline;
  width: 100%;
}

.slash-row-name {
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
