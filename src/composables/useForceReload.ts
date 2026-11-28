import { getSystemConfig, putSystemConfigByKey } from '@/api';
import { i18n } from '@/i18n';
import { useAlertStore } from '@/stores/alertStore';
import { useAuthStore } from '@/stores/authStore';
import { onScopeDispose, ref, watch } from 'vue';

export const FORCE_RELOAD_CONFIG_KEY = 'frontend_reload';
export const RELOAD_SEQUENCE = ['KeyR', 'KeyE', 'KeyL', 'KeyO', 'KeyA', 'KeyD', 'KeyW', 'KeyE', 'KeyB'] as const;
export const FORCE_RELOAD_POLL_MS = 15_000;
export const FORCE_RELOAD_GRACE_MS = 5_000;

export interface ForceReloadSignal {
  at: string;
  reason?: string;
  by?: string;
}

export interface ReloadSequenceStep {
  sequence: string[];
  matched: boolean;
}

export function advanceReloadSequence(sequence: readonly string[], code: string): ReloadSequenceStep {
  const expected = RELOAD_SEQUENCE[sequence.length];

  let next: string[];
  if (code === expected) {
    next = [...sequence, code];
  } else if (code === RELOAD_SEQUENCE[0]) {
    next = [code];
  } else {
    next = [];
  }

  if (next.length === RELOAD_SEQUENCE.length) {
    return { sequence: [], matched: true };
  }
  return { sequence: next, matched: false };
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (target.isContentEditable) {
    return true;
  }
  return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';
}

export function parseForceReloadSignal(value: unknown): ForceReloadSignal | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  const at = record.at;
  if (typeof at !== 'string' || at === '') {
    return undefined;
  }
  return {
    at,
    ...(typeof record.reason === 'string' ? { reason: record.reason } : {}),
    ...(typeof record.by === 'string' ? { by: record.by } : {}),
  };
}

export function toForceReloadValue(signal: ForceReloadSignal): Record<string, unknown> {
  return { ...signal };
}

export function reloadPage(): void {
  window.location.reload();
}

export function isSuperuser(): boolean {
  return useAuthStore().user?.is_superuser === true;
}

export async function triggerForceReload(reason?: string): Promise<boolean> {
  const authStore = useAuthStore();
  const alertStore = useAlertStore();
  if (!isSuperuser()) {
    alertStore.addItem({ level: 'error', message: i18n.global.t('error.FORBIDDEN') });
    return false;
  }
  const signal: ForceReloadSignal = {
    at: new Date().toISOString(),
    ...(reason ? { reason } : {}),
    ...(authStore.user?.username ? { by: authStore.user.username } : {}),
  };
  const { error } = await putSystemConfigByKey({ path: { key: FORCE_RELOAD_CONFIG_KEY }, body: { value: toForceReloadValue(signal) } });
  if (error) {
    alertStore.addItem({ level: 'error', message: i18n.global.t('forceReload.triggerError') });
    return false;
  }
  alertStore.addItem({ level: 'success', message: i18n.global.t('forceReload.triggered') });
  return true;
}

export function useForceReload() {
  const authStore = useAuthStore();
  const alertStore = useAlertStore();

  const pendingSignal = ref<ForceReloadSignal | undefined>(undefined);
  const lastSeenAt = ref<string | undefined>(undefined);
  const sequence = ref<string[]>([]);
  const reloading = ref(false);

  let pollTimer: ReturnType<typeof setInterval> | undefined;
  let reloadTimer: ReturnType<typeof setTimeout> | undefined;
  let applying = false;

  function clearTimers() {
    if (pollTimer !== undefined) {
      clearInterval(pollTimer);
      pollTimer = undefined;
    }
    clearReloadTimer();
  }

  function clearReloadTimer() {
    if (reloadTimer !== undefined) {
      clearTimeout(reloadTimer);
      reloadTimer = undefined;
    }
  }

  function scheduleReload() {
    if (reloading.value) {
      return;
    }
    reloading.value = true;
    alertStore.addItem({ level: 'warning', message: i18n.global.t('forceReload.incoming', { seconds: FORCE_RELOAD_GRACE_MS / 1000 }) });
    reloadTimer = setTimeout(() => {
      reloadTimer = undefined;
      reloadPage();
    }, FORCE_RELOAD_GRACE_MS);
  }

  function applySignal(signal: ForceReloadSignal) {
    pendingSignal.value = signal;
    lastSeenAt.value = signal.at;
    if (isEditableTarget(document.activeElement)) {
      return;
    }
    scheduleReload();
  }

  function applyPending() {
    if (pendingSignal.value === undefined || reloading.value) {
      return;
    }
    if (isEditableTarget(document.activeElement)) {
      return;
    }
    scheduleReload();
  }

  function deferPendingCheck() {
    setTimeout(applyPending, 0);
  }

  async function poll(): Promise<void> {
    if (applying || reloading.value) {
      return;
    }
    applying = true;
    try {
      const { data, error } = await getSystemConfig();
      if (error || !data) {
        return;
      }
      const value = data.find((entry) => entry.key === FORCE_RELOAD_CONFIG_KEY)?.value;
      const signal = parseForceReloadSignal(value);
      if (!signal) {
        return;
      }
      if (lastSeenAt.value === undefined) {
        lastSeenAt.value = signal.at;
        return;
      }
      if (signal.at === lastSeenAt.value) {
        return;
      }
      applySignal(signal);
    } finally {
      applying = false;
    }
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    if (isEditableTarget(event.target)) {
      sequence.value = [];
      return;
    }
    const step = advanceReloadSequence(sequence.value, event.code);
    sequence.value = step.sequence;
    if (!step.matched) {
      return;
    }
    if (!isSuperuser()) {
      return;
    }
    event.preventDefault();
    void triggerForceReload();
  }

  function startPolling() {
    if (pollTimer !== undefined) {
      return;
    }
    void poll();
    pollTimer = setInterval(() => {
      void poll();
    }, FORCE_RELOAD_POLL_MS);
  }

  const stopAuthWatch = watch(
    () => authStore.isAuthenticated,
    (authenticated) => {
      if (authenticated) {
        startPolling();
        return;
      }
      clearTimers();
      lastSeenAt.value = undefined;
      pendingSignal.value = undefined;
      reloading.value = false;
    },
    { immediate: true },
  );

  window.addEventListener('keydown', handleKeydown);
  document.addEventListener('focusout', deferPendingCheck);
  window.addEventListener('focus', deferPendingCheck);

  onScopeDispose(() => {
    clearTimers();
    stopAuthWatch();
    window.removeEventListener('keydown', handleKeydown);
    document.removeEventListener('focusout', deferPendingCheck);
    window.removeEventListener('focus', deferPendingCheck);
  });

  return {
    poll,
    pendingSignal,
    lastSeenAt,
    reloading,
  };
}
