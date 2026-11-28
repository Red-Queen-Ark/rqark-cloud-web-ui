import * as api from '@/api';
import { flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia, type Pinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { effectScope, type EffectScope } from 'vue';

vi.mock('@/api', () => ({ getSystemConfig: vi.fn(), putSystemConfigByKey: vi.fn() }));

import { useAuthStore } from '@/stores/authStore';
import { FORCE_RELOAD_CONFIG_KEY, FORCE_RELOAD_GRACE_MS, RELOAD_SEQUENCE, advanceReloadSequence, isEditableTarget, parseForceReloadSignal, toForceReloadValue, triggerForceReload, useForceReload } from './useForceReload';

let pinia: Pinia;
let scope: EffectScope;
let reload = vi.fn();
let originalLocation: Location;

function stubLocation() {
  originalLocation = window.location;
  reload = vi.fn();
  Object.defineProperty(window, 'location', {
    configurable: true,
    writable: true,
    value: { ...originalLocation, reload },
  });
}

function restoreLocation() {
  Object.defineProperty(window, 'location', { configurable: true, writable: true, value: originalLocation });
}

function signalValue(at: string, reason?: string) {
  return { at, ...(reason ? { reason } : {}) };
}

function storedSignal(at: string) {
  return { data: [{ key: FORCE_RELOAD_CONFIG_KEY, value: signalValue(at) }] };
}

function open() {
  let result!: ReturnType<typeof useForceReload>;
  scope = effectScope();
  scope.run(() => {
    result = useForceReload();
  });
  return result;
}

function press(code: string, target: EventTarget = document.body) {
  const event = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true });
  Object.defineProperty(event, 'target', { value: target });
  window.dispatchEvent(event);
  return event;
}

function typeSequence(target?: EventTarget) {
  for (const code of RELOAD_SEQUENCE) {
    press(code, target);
  }
}

function signInAs(superuser: boolean) {
  const auth = useAuthStore();
  auth.setTokens('access', 'refresh');
  auth.user = { id: 'u1', username: 'boss', is_superuser: superuser };
}

function typeInto(sequence: readonly string[], codes: readonly string[]) {
  let state = [...sequence];
  let matched = false;
  for (const code of codes) {
    const step = advanceReloadSequence(state, code);
    state = step.sequence;
    matched = step.matched;
  }
  return { state, matched };
}

beforeEach(() => {
  pinia = createPinia();
  setActivePinia(pinia);
  vi.useFakeTimers();
  stubLocation();
  (api.getSystemConfig as Mock).mockReset();
  (api.putSystemConfigByKey as Mock).mockReset();
  (api.getSystemConfig as Mock).mockResolvedValue({ data: [] });
  (api.putSystemConfigByKey as Mock).mockResolvedValue({ data: {} });
});

afterEach(() => {
  scope?.stop();
  restoreLocation();
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('advanceReloadSequence', () => {
  it('collects the sequence as it is typed', () => {
    const { state, matched } = typeInto([], ['KeyR', 'KeyE', 'KeyL']);

    expect(state).toEqual(['KeyR', 'KeyE', 'KeyL']);
    expect(matched).toBe(false);
  });

  it('reports a match when the whole sequence lands', () => {
    const { state, matched } = typeInto([], [...RELOAD_SEQUENCE]);

    expect(matched).toBe(true);
    expect(state).toEqual([]);
  });

  it('restarts when the first key is typed again', () => {
    const { state } = typeInto([], ['KeyR', 'KeyR']);

    expect(state).toEqual(['KeyR']);
  });

  it('drops the run on an unrelated key', () => {
    const { state } = typeInto([], ['KeyR', 'KeyE', 'KeyX']);

    expect(state).toEqual([]);
  });

  it('recovers a sequence interrupted mid-way', () => {
    const { state, matched } = typeInto(['KeyR', 'KeyE'], [...RELOAD_SEQUENCE.slice(2)]);

    expect(matched).toBe(true);
    expect(state).toEqual([]);
  });
});

describe('isEditableTarget', () => {
  it('treats an input as editable', () => {
    expect(isEditableTarget(document.createElement('input'))).toBe(true);
  });

  it('treats a textarea as editable', () => {
    expect(isEditableTarget(document.createElement('textarea'))).toBe(true);
  });

  it('treats a select as editable', () => {
    expect(isEditableTarget(document.createElement('select'))).toBe(true);
  });

  it('treats a contenteditable node as editable', () => {
    const div = document.createElement('div');
    div.contentEditable = 'true';
    Object.defineProperty(div, 'isContentEditable', { value: true });

    expect(isEditableTarget(div)).toBe(true);
  });

  it('treats a plain node as not editable', () => {
    expect(isEditableTarget(document.createElement('div'))).toBe(false);
  });

  it('treats a missing target as not editable', () => {
    expect(isEditableTarget(null)).toBe(false);
  });
});

describe('parseForceReloadSignal', () => {
  it('reads a signal with a timestamp', () => {
    expect(parseForceReloadSignal({ at: '2026-01-01T00:00:00Z' })).toEqual({ at: '2026-01-01T00:00:00Z' });
  });

  it('keeps the reason and the caller when present', () => {
    expect(parseForceReloadSignal({ at: '2026-01-01T00:00:00Z', reason: 'deploy', by: 'boss' })).toEqual({ at: '2026-01-01T00:00:00Z', reason: 'deploy', by: 'boss' });
  });

  it('rejects a value with no timestamp', () => {
    expect(parseForceReloadSignal({})).toBeUndefined();
    expect(parseForceReloadSignal({ at: '' })).toBeUndefined();
  });

  it('rejects a value that is not an object', () => {
    expect(parseForceReloadSignal(null)).toBeUndefined();
    expect(parseForceReloadSignal('now')).toBeUndefined();
  });
});

describe('toForceReloadValue', () => {
  it('round-trips through the parser', () => {
    const signal = { at: '2026-01-01T00:00:00Z', reason: 'deploy', by: 'boss' };

    expect(parseForceReloadSignal(toForceReloadValue(signal))).toEqual(signal);
  });
});

describe('useForceReload', () => {
  it('polls the stored signal once signed in', async () => {
    signInAs(false);
    open();
    await flushPromises();

    expect(api.getSystemConfig).toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(15_000);
    expect(api.getSystemConfig).toHaveBeenCalledTimes(2);
  });

  it('takes the signal already stored as the baseline without reloading', async () => {
    signInAs(false);
    (api.getSystemConfig as Mock).mockResolvedValue(storedSignal('2026-01-01T00:00:00Z'));
    const force = open();
    await flushPromises();

    expect(force.lastSeenAt.value).toBe('2026-01-01T00:00:00Z');
    expect(force.reloading.value).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads after the grace period when a newer signal lands', async () => {
    signInAs(false);
    (api.getSystemConfig as Mock).mockResolvedValue(storedSignal('2026-01-01T00:00:00Z'));
    const force = open();
    await flushPromises();

    (api.getSystemConfig as Mock).mockResolvedValue(storedSignal('2026-01-02T00:00:00Z'));
    await force.poll();

    expect(force.reloading.value).toBe(true);
    expect(reload).not.toHaveBeenCalled();

    vi.advanceTimersByTime(FORCE_RELOAD_GRACE_MS);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('holds the reload while an input has focus, and runs it once focus leaves', async () => {
    signInAs(false);
    (api.getSystemConfig as Mock).mockResolvedValue(storedSignal('2026-01-01T00:00:00Z'));
    const force = open();
    await flushPromises();

    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();

    (api.getSystemConfig as Mock).mockResolvedValue(storedSignal('2026-01-02T00:00:00Z'));
    await force.poll();

    expect(force.pendingSignal.value?.at).toBe('2026-01-02T00:00:00Z');
    expect(force.reloading.value).toBe(false);

    vi.advanceTimersByTime(FORCE_RELOAD_GRACE_MS * 4);
    expect(reload).not.toHaveBeenCalled();

    input.blur();
    document.dispatchEvent(new Event('focusout'));
    await vi.advanceTimersByTimeAsync(0);
    await flushPromises();

    expect(force.reloading.value).toBe(true);
    vi.advanceTimersByTime(FORCE_RELOAD_GRACE_MS);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('ignores the same signal on a later poll', async () => {
    signInAs(false);
    (api.getSystemConfig as Mock).mockResolvedValue(storedSignal('2026-01-01T00:00:00Z'));
    const force = open();
    await flushPromises();

    await force.poll();
    vi.advanceTimersByTime(FORCE_RELOAD_GRACE_MS);

    expect(reload).not.toHaveBeenCalled();
  });

  it('stops polling when the session ends', async () => {
    signInAs(false);
    open();
    await flushPromises();

    useAuthStore().clearSession();
    await flushPromises();

    (api.getSystemConfig as Mock).mockClear();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(api.getSystemConfig).not.toHaveBeenCalled();
  });

  it('sends the signal when a superuser types reloadweb', async () => {
    signInAs(true);
    open();
    await flushPromises();
    (api.putSystemConfigByKey as Mock).mockClear();

    const event = press('KeyR');

    expect(event.defaultPrevented).toBe(false);

    for (const code of RELOAD_SEQUENCE.slice(1)) {
      press(code);
    }
    await flushPromises();

    expect(api.putSystemConfigByKey).toHaveBeenCalledTimes(1);
    expect(api.putSystemConfigByKey).toHaveBeenCalledWith(expect.objectContaining({ path: { key: FORCE_RELOAD_CONFIG_KEY } }));
  });

  it('ignores reloadweb typed by a non-superuser', async () => {
    signInAs(false);
    open();
    await flushPromises();
    (api.putSystemConfigByKey as Mock).mockClear();

    typeSequence();
    await flushPromises();

    expect(api.putSystemConfigByKey).not.toHaveBeenCalled();
  });

  it('ignores reloadweb typed into an input', async () => {
    signInAs(true);
    open();
    await flushPromises();
    (api.putSystemConfigByKey as Mock).mockClear();

    const input = document.createElement('input');
    document.body.appendChild(input);
    typeSequence(input);
    await flushPromises();

    expect(api.putSystemConfigByKey).not.toHaveBeenCalled();
  });

  it('refuses to send the signal for a non-superuser', async () => {
    signInAs(false);
    open();

    const ok = await triggerForceReload();

    expect(ok).toBe(false);
    expect(api.putSystemConfigByKey).not.toHaveBeenCalled();
  });

  it('reports a failed send', async () => {
    signInAs(true);
    open();
    (api.putSystemConfigByKey as Mock).mockResolvedValue({ error: { code: 'INTERNAL' } });

    const ok = await triggerForceReload();

    expect(ok).toBe(false);
  });

  it('stamps the signal with the caller and the time', async () => {
    signInAs(true);
    open();

    const ok = await triggerForceReload('deploy');

    expect(ok).toBe(true);
    const [[call]] = (api.putSystemConfigByKey as Mock).mock.calls;
    const value = call.body.value as { at: string; by: string; reason: string };
    expect(value.by).toBe('boss');
    expect(value.reason).toBe('deploy');
    expect(Number.isNaN(Date.parse(value.at))).toBe(false);
  });
});
