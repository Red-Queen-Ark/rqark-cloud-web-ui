import * as api from '@/api';
import { fetchActiveSessions } from '@/api-client/activeSessions';
import { i18n } from '@/i18n';
import { useChatStore } from '@/stores/chatStore';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia, type Pinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { defineComponent } from 'vue';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import SidebarChatSessionsList from './SidebarChatSessionsList.vue';

vi.mock('@/api', () => ({ getSessions: vi.fn(), getProjects: vi.fn() }));
vi.mock('@/api-client/activeSessions', () => ({ fetchActiveSessions: vi.fn() }));

const latest = { id: 'session-latest', title: 'Latest chat', created_at: '2026-04-05T06:07:08Z', updated_at: '2026-04-08T09:10:11Z' };
const older = { id: 'session-older', title: 'Older chat', created_at: '2026-04-04T06:07:08Z', updated_at: '2026-04-05T06:07:08Z' };

const Blank = defineComponent({ template: '<div />' });

function createTestRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/:lang', name: 'home', component: Blank },
      { path: '/:lang/chat/:uuid', name: 'chat', component: Blank },
    ],
  });
}

let pinia: Pinia;

async function mountList(path = '/en') {
  const router = createTestRouter();
  await router.push(path);
  await router.isReady();
  const wrapper = mount(SidebarChatSessionsList, { global: { plugins: [i18n, router, pinia] } });
  await flushPromises();
  return wrapper;
}

describe('SidebarChatSessionsList running sessions', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    pinia = createPinia();
    setActivePinia(pinia);
    vi.clearAllMocks();
    (fetchActiveSessions as Mock).mockResolvedValue([]);
    (api.getSessions as Mock).mockResolvedValue({ data: [latest, older] });
    (api.getProjects as Mock).mockResolvedValue({ data: [] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('marks the session that is answering', async () => {
    (fetchActiveSessions as Mock).mockResolvedValue([latest.id]);

    const wrapper = await mountList();

    const row = wrapper.findAll('[data-testid="sidebar-chat-session-list"] a')[0];
    expect(row.find('svg').exists()).toBe(true);
    expect(useChatStore().isSessionActive(latest.id)).toBe(true);
    expect(useChatStore().isSessionActive(older.id)).toBe(false);
  });

  it('leaves a quiet session unmarked', async () => {
    (fetchActiveSessions as Mock).mockResolvedValue([]);

    const wrapper = await mountList();

    const row = wrapper.findAll('[data-testid="sidebar-chat-session-list"] a')[0];
    expect(row.find('svg').exists()).toBe(false);
  });

  it('keeps the last known marks when the cloud cannot be reached', async () => {
    (fetchActiveSessions as Mock).mockResolvedValue([latest.id]);

    await mountList();
    expect(useChatStore().isSessionActive(latest.id)).toBe(true);

    (fetchActiveSessions as Mock).mockResolvedValue(null);
    await vi.advanceTimersByTimeAsync(5000);

    expect(useChatStore().isSessionActive(latest.id)).toBe(true);
  });

  it('drops the mark once the session stops answering', async () => {
    (fetchActiveSessions as Mock).mockResolvedValue([latest.id]);

    await mountList();
    expect(useChatStore().isSessionActive(latest.id)).toBe(true);

    (fetchActiveSessions as Mock).mockResolvedValue([]);
    await vi.advanceTimersByTimeAsync(5000);

    expect(useChatStore().isSessionActive(latest.id)).toBe(false);
  });
});
