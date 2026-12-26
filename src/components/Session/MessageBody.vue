<template>
  <!-- eslint-disable-next-line vue/no-v-html -- output of renderMarkdown(), which sanitises with DOMPurify -->
  <div v-if="html" class="markdown-body min-w-0" v-html="html"></div>
  <pre v-else class="max-w-full font-mono text-xs break-words whitespace-pre-wrap">{{ raw }}</pre>
</template>

<script setup lang="ts">
import { scheduleSyntaxHighlight } from '@/utils/syntaxHighlight';
import { onMounted, onUpdated } from 'vue';

defineProps<{
  html: string | null;

  raw: string;
}>();

onMounted(scheduleSyntaxHighlight);
onUpdated(scheduleSyntaxHighlight);
</script>
