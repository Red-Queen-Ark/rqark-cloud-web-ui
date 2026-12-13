<template>
  <li class="session-group min-w-0" data-testid="sidebar-new-session">
    <RouterLink :to="{ name: 'home', params: { lang } }" :class="{ 'menu-active': isHome }" data-testid="sidebar-chat-new">
      <PlusIcon class="h-4 w-4" />
      {{ t('chat.newSession') }}
    </RouterLink>
  </li>

  <SidebarProjectsList :sessions="sessions" :lang="lang" :active-session-id="activeSessionId" @deleted="handleDeleted" />

  <li class="session-group min-w-0" data-testid="sidebar-chat-sessions">
    <div class="flex items-center gap-1">
      <button
        type="button"
        class="text-base-content/70 hover:text-base-content flex min-w-0 flex-1 items-center gap-1 px-3 py-1.5 text-xs font-semibold tracking-wide uppercase"
        :aria-expanded="expanded"
        data-testid="sidebar-chat-sessions-toggle"
        @click="expanded = !expanded"
      >
        <ChevronRightIcon class="h-3 w-3 shrink-0 transition-transform" :class="{ 'rotate-90': expanded }" />
        <span class="truncate">{{ t('chat.title') }}</span>
        <span v-if="unfiled.length > 0" class="text-base-content/40 shrink-0 tabular-nums">{{ unfiled.length }}</span>
      </button>
    </div>

    <ul v-if="expanded" class="min-w-0" data-testid="sidebar-chat-session-list">
      <SidebarSessionRow v-for="session in unfiled" :key="session.id" :session="session" :lang="lang" :active="isActive(session)" @deleted="handleDeleted" @renamed="handleRenamed" />
    </ul>
  </li>
</template>

<script setup lang="ts">
import { getSessions, type ApiSessionDto } from '@/api';
import { fetchActiveSessions } from '@/api-client/activeSessions';
import ChevronRightIcon from '@/components/svg/ChevronRightIcon.vue';
import PlusIcon from '@/components/svg/PlusIcon.vue';
import { useApiError } from '@/composables/useApiError';
import { SESSION_SOURCE } from '@/config/sessionSource';
import { useAlertStore } from '@/stores/alertStore';
import { useChatStore } from '@/stores/chatStore';
import { useProjectStore } from '@/stores/projectStore';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import SidebarProjectsList from './SidebarProjectsList.vue';
import SidebarSessionRow from './SidebarSessionRow.vue';

const POLL_INTERVAL_MS = 5000;

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const alertStore = useAlertStore();
const apiError = useApiError();
const chatStore = useChatStore();
const projectStore = useProjectStore();

const sessions = ref<ApiSessionDto[]>([]);
const expanded = ref(true);
const lang = computed(() => route.params.lang as string);

const isHome = computed(() => route.name === 'home');
const activeSessionId = computed(() => (typeof route.params.uuid === 'string' ? route.params.uuid : undefined));

const unfiled = computed(() => sessions.value.filter((session) => !session.project_id));

let pollTimer: ReturnType<typeof setInterval> | undefined;

let loadFailed = false;

function isActive(session: ApiSessionDto): boolean {
  return route.name === 'chat' && Boolean(session.id) && session.id === activeSessionId.value;
}

function timestamp(value?: string): number {
  return value ? new Date(value).getTime() : 0;
}

function byRecency(a: ApiSessionDto, b: ApiSessionDto): number {
  return timestamp(b.updated_at ?? b.created_at) - timestamp(a.updated_at ?? a.created_at);
}

async function loadSessions() {
  const { data, error } = await getSessions({ query: { source: SESSION_SOURCE } });
  if (error || !data) {
    if (!loadFailed) {
      loadFailed = true;
      alertStore.addItem({ level: 'error', message: apiError(error, 'chat.loadError') });
    }
    return;
  }
  loadFailed = false;

  sessions.value = [...data].sort(byRecency);
  chatStore.setSessionTitles(sessions.value);
  chatStore.setSessionProjects(sessions.value);
}

async function loadActiveSessions() {
  const active = await fetchActiveSessions();
  if (active === null) {
    return;
  }
  chatStore.setActiveSessions(active);
}

function handleRenamed(id: string, title: string) {
  const session = sessions.value.find((candidate) => candidate.id === id);
  if (session) {
    session.title = title;
  }
}

function handleDeleted(id: string) {
  sessions.value = sessions.value.filter((session) => session.id !== id);

  if (route.name === 'chat' && route.params.uuid === id) {
    void router.push({ name: 'home', params: { lang: lang.value } });
  }
}

onMounted(async () => {
  await Promise.all([loadSessions(), loadActiveSessions(), projectStore.load()]);
  pollTimer = setInterval(() => {
    void loadSessions();
    void loadActiveSessions();
  }, POLL_INTERVAL_MS);
});

onUnmounted(() => {
  if (pollTimer !== undefined) {
    clearInterval(pollTimer);
  }
});
</script>

<style scoped>
.session-group,
.session-group > ul,
.session-group > ul > li {
  display: block;
  max-width: 100%;
  min-width: 0;
  white-space: normal;
}

.session-group :deep(ul > li > a) {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
}
</style>
