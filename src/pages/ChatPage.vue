<template>
  <div data-testid="chat-page">
    <div ref="planDock" class="fixed inset-x-0 top-12 z-30 pt-3.5 sm:top-14 lg:left-72 md:mx-10" data-testid="chat-plan-dock">
      <ChatPlanCard :items="chatSocket.planItems" class="shadow-md" />
    </div>
    <div id="chat-history" ref="history" class="md:mx-10 flex flex-col" :class="{ 'h-[100dvh] justify-center': chatSocket.loading }" :style="historyStyle">
      <ChatMessage :messages="chatSocket.history" :loading="chatSocket.loading" :busy="reverting || chatSocket.streaming" :streaming-from-seq="chatSocket.streamingFromSeq" @revert="handleRevert" />
    </div>
    <div ref="dock" class="chat-input-dock fixed inset-x-0 z-30 lg:left-72 md:mx-8 mb-2" data-testid="chat-input-dock">
      <div v-if="!pinned" class="pointer-events-none absolute inset-x-0 bottom-full mb-3 flex justify-end px-4">
        <ScrollToBottomButton class="pointer-events-auto" @click="scrollToBottom" />
      </div>
      <ChatInputArea
        ref="inputArea"
        :agents="chatSocket.agentNames"
        :initial-agent="chatStore.agentFor(sessionId) ?? chatSocket.sessionAgentName"
        :initial-provider="chatStore.providerFor(sessionId) ?? chatSocket.sessionProviderName"
        :default-agent="chatSocket.defaultAgent"
        :providers="chatSocket.providers"
        :projects="projectStore.sorted"
        :project="sessionProject"
        :status="chatSocket.status"
        :streaming="chatSocket.streaming"
        @project-change="changeProject"
        @provider-change="changeProvider"
        @submit="handleSubmit"
        @content-change="saveDraft"
        @stop="chatSocket.stop"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import ChatInputArea from '@/components/Chat/ChatInputArea.vue';
import ChatMessage from '@/components/Chat/ChatMessage.vue';
import ChatPlanCard from '@/components/Chat/ChatPlanCard.vue';
import ScrollToBottomButton from '@/components/Chat/ScrollToBottomButton.vue';
import { useApiError } from '@/composables/useApiError';
import { useChatSocket } from '@/composables/useChatSocket';
import { useStickyScroll } from '@/composables/useStickyScroll';
import { useVisualViewportInsets } from '@/composables/useVisualViewportInsets';
import { putSessionsByUuid, type ApiUpdateSessionRequest } from '@/api';
import { useAlertStore } from '@/stores/alertStore';
import { useChatStore } from '@/stores/chatStore';
import { useProjectStore } from '@/stores/projectStore';

const STOP_COMMAND = '/stop';

const route = useRoute();
const router = useRouter();
const sessionId = computed(() => (typeof route.params.uuid === 'string' ? route.params.uuid : undefined));
const chatSocket = useChatSocket(sessionId);
const chatStore = useChatStore();
const projectStore = useProjectStore();
const alertStore = useAlertStore();
const apiError = useApiError();
const { t } = useI18n();

useVisualViewportInsets();

const inputArea = ref<InstanceType<typeof ChatInputArea> | null>(null);
const planDock = ref<HTMLElement | null>(null);
const planHeight = ref(0);
const history = ref<HTMLElement | null>(null);
const dock = ref<HTMLElement | null>(null);
const dockHeight = ref(160);
const reverting = ref(false);
const { pinned, scrollToBottom } = useStickyScroll(history);

const historyStyle = computed<Record<string, string>>(() => {
  const style: Record<string, string> = { '--chat-sticky-top': `${planHeight.value}px` };
  if (!chatSocket.loading) {
    style.paddingTop = `${planHeight.value}px`;
    style.paddingBottom = `${dockHeight.value}px`;
  }
  return style;
});

let planObserver: ResizeObserver | undefined;
let dockObserver: ResizeObserver | undefined;

watch(sessionId, (id) => {
  restoreDraft(id);
  scrollToBottom();
});

function saveDraft(text: string) {
  const id = sessionId.value;
  if (id) {
    chatStore.setDraft(id, text);
  }
}

function restoreDraft(id: string | undefined) {
  inputArea.value?.setText(id ? (chatStore.sessionDrafts[id] ?? '') : '');
}

function handleSubmit(payload: { content: string; agent: string; provider: string; images?: string[] }) {
  const id = sessionId.value;

  if (payload.content === STOP_COMMAND) {
    chatSocket.stop();
    inputArea.value?.clear();
    if (id) {
      chatStore.clearDraft(id);
    }
    return;
  }
  chatSocket.send(
    payload.content,
    payload.agent,
    payload.provider,
    () => {
      inputArea.value?.clear();
      if (id) {
        chatStore.clearDraft(id);
      }
    },
    payload.images ?? [],
  );

  if (id) {
    chatStore.setSessionAgent(id, payload.agent);
    chatStore.setSessionProvider(id, payload.provider);
  }
  scrollToBottom();
}

const sessionProject = computed(() => (sessionId.value ? (chatStore.sessionProjects[sessionId.value] ?? null) : null));

function changeProvider(provider: string) {
  const id = sessionId.value;
  if (!id || !provider) {
    return;
  }
  chatStore.setSessionProvider(id, provider);
  void putSessionsByUuid({ path: { uuid: id }, body: { provider_name: provider } as ApiUpdateSessionRequest });
}

async function changeProject(projectId: string | null) {
  const id = sessionId.value;
  if (!id) {
    return;
  }
  const previous = chatStore.sessionProjects[id] ?? null;
  if (previous === projectId) {
    return;
  }

  chatStore.setSessionProject(id, projectId);
  const { error } = await putSessionsByUuid({ path: { uuid: id }, body: { project_id: projectId } as ApiUpdateSessionRequest });
  if (error) {
    chatStore.setSessionProject(id, previous);
    alertStore.addItem({ level: 'error', message: apiError(error, 'projects.changeError') });
    return;
  }
  alertStore.addItem({ level: 'info', message: t('projects.changeNextTurn') });
}

async function handleRevert(messageId: string) {
  if (reverting.value) {
    return;
  }
  reverting.value = true;
  try {
    await chatSocket.revert(messageId);
  } finally {
    reverting.value = false;
  }
}

onMounted(async () => {
  restoreDraft(sessionId.value);
  if (planDock.value && typeof ResizeObserver !== 'undefined') {
    planObserver = new ResizeObserver((entries) => {
      planHeight.value = Math.round((entries[0]?.target as HTMLElement | undefined)?.offsetHeight ?? 0);
    });
    planObserver.observe(planDock.value);
  }
  if (dock.value && typeof ResizeObserver !== 'undefined') {
    dockObserver = new ResizeObserver((entries) => {
      dockHeight.value = Math.round((entries[0]?.target as HTMLElement | undefined)?.offsetHeight ?? 0) + 16;
      if (pinned.value) {
        scrollToBottom();
      }
    });
    dockObserver.observe(dock.value);
  }
  await chatSocket.load();

  if (!chatSocket.missing) {
    void projectStore.load();
    const pending = chatStore.takePendingTurn(sessionId.value ?? '');
    if (pending) {
      chatStore.setSessionAgent(pending.sessionId, pending.agent);
      chatStore.setSessionProvider(pending.sessionId, pending.provider);
      if (pending.provider) {
        void putSessionsByUuid({ path: { uuid: pending.sessionId }, body: { provider_name: pending.provider } as ApiUpdateSessionRequest });
      }
      chatSocket.send(pending.content, pending.agent, pending.provider, undefined, pending.images ?? []);
    }
  }
});

watch(
  () => chatSocket.missing,
  (missing) => {
    if (missing) {
      void router.replace({ name: 'home', params: { lang: route.params.lang as string } });
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  planObserver?.disconnect();
  dockObserver?.disconnect();
});
</script>
