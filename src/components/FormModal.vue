<template>
  <div data-testid="form-modal" class="modal modal-open">
    <div data-testid="form-modal-box" class="modal-box flex max-h-[calc(100vh-6rem)] flex-col self-center overflow-hidden" :class="[{ 'max-w-2xl': wide }, boxClass]">
      <div class="flex shrink-0 items-start justify-between gap-3">
        <div class="min-w-0">
          <h3 class="text-lg font-bold">{{ title }}</h3>
          <p v-if="description" class="text-base-content/60 pt-1 text-sm">{{ description }}</p>
        </div>
        <slot name="header-actions"></slot>
      </div>

      <div data-testid="form-modal-fields" class="scrollbar-thin min-h-0 flex-1 space-y-3 overflow-y-auto py-4">
        <slot></slot>
      </div>

      <div class="modal-action shrink-0">
        <button class="btn btn-ghost" @click="emit('cancel')">{{ cancelLabel }}</button>
        <button v-if="!readonly" class="btn" :class="confirmClass" :disabled="saving" @click="emit('confirm')">
          <span v-if="saving" class="loading loading-spinner loading-sm"></span>
          {{ confirmLabel }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    title: string;
    description?: string;
    confirmLabel?: string;
    cancelLabel: string;

    confirmClass?: string;
    saving?: boolean;
    wide?: boolean;

    boxClass?: string;
    readonly?: boolean;
  }>(),
  { description: '', confirmLabel: '', confirmClass: 'btn-primary', saving: false, wide: false, boxClass: '', readonly: false },
);

const emit = defineEmits<{
  cancel: [];
  confirm: [];
}>();
</script>
