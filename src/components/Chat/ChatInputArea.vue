<template>
  <div id="chat-input-area" class="py-2 px-3 bg-base-100 shrink-0 relative" @dragenter.prevent="onDragOver" @dragover.prevent="onDragOver" @dragleave="onDragLeave" @drop.prevent="onDrop">
    <SlashCommandPanel :entries="slashEntries" :active-index="slashIndex" :label="t('chat.slashPanelLabel')" @select="completeSlash" @hover="slashIndex = $event" />
    <FileMentionPanel :entries="fileEntries" :active-index="fileIndex" :label="t('chat.filePanelLabel')" @select="completeMention" @hover="fileIndex = $event" />
    <div v-if="dragging" data-testid="chat-drop-overlay" class="absolute inset-0 z-10 m-2 rounded-box border-2 border-dashed border-primary bg-base-100/85 flex items-center justify-center gap-1.5 text-sm text-primary pointer-events-none">
      <UploadIcon class="h-5 w-5" />
      {{ t('chat.dropImage') }}
    </div>
    <div class="bg-base-200 rounded-box border border-base-300">
      <div class="flex flex-wrap items-center gap-1 border-b border-base-300/50 px-2 py-1.5">
        <div class="dropdown dropdown-top">
          <button type="button" tabindex="0" data-testid="chat-project-select" :data-value="selectedProject" class="btn btn-soft btn-sm btn-square" :title="projectTitle" :aria-label="`${t('chat.projectLabel')}: ${projectButtonLabel}`">
            <FolderIcon class="h-5 w-5" />
          </button>
          <ul tabindex="0" class="dropdown-content menu z-50 mb-2 max-h-64 w-56 flex-nowrap overflow-y-auto rounded-box border border-base-300 bg-base-200 p-1 shadow-lg">
            <li class="menu-title px-3 pt-1 text-xs opacity-60">{{ t('chat.projectLabel') }}</li>
            <li>
              <button type="button" data-testid="chat-project-option" data-value="" :class="{ 'menu-active': selectedProject === '' }" @click="pickProject('')">{{ t('chat.noProject') }}</button>
            </li>
            <li v-for="item in projects" :key="item.id">
              <button type="button" data-testid="chat-project-option" :data-value="item.id ?? ''" :class="{ 'menu-active': selectedProject === (item.id ?? '') }" @click="pickProject(item.id ?? '')">{{ item.project_name }}</button>
            </li>
          </ul>
        </div>
        <div class="dropdown dropdown-top">
          <button
            type="button"
            tabindex="0"
            data-testid="chat-agent-select"
            :data-value="selectedAgent"
            class="btn btn-soft btn-sm btn-square"
            :title="`${t('chat.agentLabel')}: ${selectedAgent}`"
            :aria-label="`${t('chat.agentLabel')}: ${selectedAgent}`"
          >
            <UserIcon class="h-5 w-5" />
          </button>
          <ul tabindex="0" class="dropdown-content menu z-50 mb-2 max-h-64 w-56 flex-nowrap overflow-y-auto rounded-box border border-base-300 bg-base-200 p-1 shadow-lg">
            <li class="menu-title px-3 pt-1 text-xs opacity-60">{{ t('chat.agentLabel') }}</li>
            <li v-if="agents.length === 0">
              <button type="button" disabled>{{ t('chat.noAgents') }}</button>
            </li>
            <li v-for="(agent, index) in agents" :key="index">
              <button type="button" data-testid="chat-agent-option" :data-value="agent" :class="{ 'menu-active': selectedAgent === agent }" @click="pickAgent(agent)">{{ agent }}</button>
            </li>
          </ul>
        </div>
        <div class="dropdown dropdown-top">
          <button
            type="button"
            tabindex="0"
            data-testid="chat-provider-select"
            :data-value="selectedProvider"
            class="btn btn-soft btn-sm btn-square"
            :title="`${t('chat.modelLabel')}: ${selectedProvider}`"
            :aria-label="`${t('chat.modelLabel')}: ${selectedProvider}`"
          >
            <BoltIcon class="h-5 w-5" />
          </button>
          <ul tabindex="0" class="dropdown-content menu z-50 mb-2 max-h-64 w-56 flex-nowrap overflow-y-auto rounded-box border border-base-300 bg-base-200 p-1 shadow-lg">
            <li class="menu-title px-3 pt-1 text-xs opacity-60">{{ t('chat.modelLabel') }}</li>
            <li v-if="providers.length === 0">
              <button type="button" disabled>{{ t('chat.noProviders') }}</button>
            </li>
            <li v-for="(provider, index) in providers" :key="providerDisplayName(provider) || index">
              <button
                type="button"
                data-testid="chat-provider-option"
                :data-value="providerDisplayName(provider)"
                :class="{ 'menu-active': selectedProvider === providerDisplayName(provider) }"
                @click="pickProvider(providerDisplayName(provider))"
              >
                {{ providerDisplayName(provider) }}
              </button>
            </li>
          </ul>
        </div>
      </div>
      <div v-if="images.length > 0" data-testid="chat-images" class="flex flex-wrap gap-2 px-3 pt-2">
        <div v-for="(image, index) in images" :key="image.id" data-testid="chat-image" class="relative">
          <img v-if="image.dataUri" :src="image.dataUri" :alt="image.name" class="rounded-box h-16 w-16 p-1 object-cover bg-base-200/40 border" :class="image.status === 'error' ? 'border-error opacity-50' : 'border-base-300'" />
          <div v-else class="rounded-box h-16 w-16 p-1 flex items-center justify-center bg-base-200/40 border border-base-300">
            <span v-if="image.status === 'reading'" data-testid="chat-image-reading" class="loading loading-spinner loading-xs" :title="t('chat.imageReading')"></span>
            <ImageIcon v-else class="h-6 w-6 opacity-40" />
          </div>
          <button
            v-if="image.status === 'error'"
            type="button"
            data-testid="chat-image-retry"
            class="btn btn-circle btn-xs btn-warning absolute -bottom-1.5 -left-1.5"
            :title="t('chat.imageRetry')"
            :aria-label="t('chat.imageRetry')"
            @click="retryImage(index)"
          >
            <RefreshIcon class="h-3 w-3" />
          </button>
          <button type="button" data-testid="chat-image-remove" class="btn btn-circle btn-xs absolute -top-1.5 -right-1.5" :title="t('chat.removeImage')" :aria-label="t('chat.removeImage')" @click="removeImage(index)">
            <CloseIcon class="h-3 w-3" />
          </button>
        </div>
      </div>
      <div class="py-2 px-3">
        <div class="min-h-9 max-h-32 overflow-y-auto scrollbar-thin">
          <div
            id="chat-input-editor"
            ref="inputRef"
            data-testid="chat-input"
            contenteditable="true"
            class="w-full py-1.5 px-1 bg-transparent outline-none text-sm text-base-content whitespace-pre-wrap"
            :placeholder="t('chat.inputPlaceholder')"
            role="textbox"
            aria-multiline="true"
            :aria-label="t('chat.inputPlaceholder')"
            @keydown="handleKeydown"
            @input="handleInput"
            @paste="handlePaste"
            @blur="handleBlur"
            @compositionstart="handleCompositionStart"
            @compositionend="handleCompositionEnd"
          ></div>
        </div>
      </div>

      <div class="flex items-center gap-2 px-3 pb-2 pt-1.5 border-t border-base-300/50 bg-base-300/30 rounded-b-box">
        <div v-if="statusClass" data-testid="chat-status" :class="['status', statusClass]" :aria-label="statusLabel" :title="statusLabel"></div>
        <div class="ml-auto flex shrink-0 items-center gap-1">
          <input ref="imageInputRef" data-testid="chat-image-input" type="file" accept="image/*" multiple class="hidden" @change="pickImages" />
          <input ref="cameraInputRef" data-testid="chat-camera-input" type="file" accept="image/*" capture="environment" class="hidden" @change="pickImages" />
          <button v-if="!streaming" id="chat-input-image-btn" data-testid="chat-image-attach" class="btn btn-ghost btn-sm btn-square" :title="t('chat.attachImage')" :aria-label="t('chat.attachImage')" @click="imageInputRef?.click()">
            <ImageIcon class="h-5 w-5" />
          </button>
          <button v-if="!streaming" id="chat-input-camera-btn" data-testid="chat-camera" class="btn btn-ghost btn-sm btn-square" :title="t('chat.takePhoto')" :aria-label="t('chat.takePhoto')" @click="cameraInputRef?.click()">
            <CameraIcon class="h-5 w-5" />
          </button>
          <button v-if="micAvailable" id="chat-input-voice-btn" data-testid="chat-voice" class="btn btn-sm btn-square" :class="voiceClass" :title="voiceLabel" :aria-label="voiceLabel" :aria-pressed="voiceOn" @click="toggleVoice">
            <span v-if="voiceConnecting" class="loading loading-spinner loading-xs"></span>
            <WaveformIcon v-else class="h-5 w-5" :class="voiceListening ? 'animate-pulse' : ''" />
          </button>
          <button
            v-if="!streaming && micAvailable && !voiceOn"
            id="chat-input-mic-btn"
            data-testid="chat-mic"
            class="btn btn-sm btn-square"
            :class="isRecording ? 'btn-error' : 'btn-ghost'"
            :disabled="isTranscribing"
            :title="micLabel"
            :aria-label="micLabel"
            :aria-pressed="isRecording"
            @click="toggleRecording"
          >
            <span v-if="isTranscribing" class="loading loading-spinner loading-xs"></span>
            <MicIcon v-else class="h-5 w-5" />
          </button>
          <button v-if="streaming" id="chat-input-stop-btn" data-testid="chat-stop" class="btn btn-error btn-sm btn-square" :title="t('chat.stop')" :aria-label="t('chat.stop')" @click="emit('stop')">
            <StopIcon class="h-5 w-5" />
          </button>
          <button v-else id="chat-input-send-btn" data-testid="chat-send" class="btn btn-primary btn-sm btn-square" :disabled="!canSend" :title="t('chat.send')" :aria-label="t('chat.send')" @click="submit">
            <SendIcon class="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { ApiProjectDto, ApiProviderSummaryDto } from '@/api';
import { CHAT_STATUS, type ChatStatus } from '@/config/chatStatus';
import { projectPathLabel } from '@/config/projects';
import { providerDisplayName } from '@/config/providers';
import { slashEntries as buildSlashEntries, type SlashEntry } from '@/config/slashCommands';
import type { WorkspaceEntry } from '@/config/workspace';
import { completeWorkspace } from '@/api-client/workspace';
import { mentionQuery, type MentionQuery } from '@/components/Chat/fileMention';
import { IMAGE_MAX_BYTES, IMAGE_MAX_PER_MESSAGE, IMAGE_TYPES, clipboardImages, dataUriBytes, droppedImages, shrinkImage } from '@/components/Chat/imageAttachment';
import { useSkillList } from '@/composables/useSkillList';
import { useSopList } from '@/composables/useSopList';
import { useSpeechAvailability } from '@/composables/useSpeechAvailability';
import { canRecord, useRecorder } from '@/composables/useRecorder';
import { canStream, useVoiceStream } from '@/composables/useVoiceStream';
import { useAlertStore } from '@/stores/alertStore';
import { isTouchPrimaryInput } from '@/utils/pointer';
import SlashCommandPanel from '@/components/Chat/SlashCommandPanel.vue';
import FileMentionPanel from '@/components/Chat/FileMentionPanel.vue';
import BoltIcon from '@/components/svg/BoltIcon.vue';
import CameraIcon from '@/components/svg/CameraIcon.vue';
import CloseIcon from '@/components/svg/CloseIcon.vue';
import ImageIcon from '@/components/svg/ImageIcon.vue';
import MicIcon from '@/components/svg/MicIcon.vue';
import RefreshIcon from '@/components/svg/RefreshIcon.vue';
import SendIcon from '@/components/svg/SendIcon.vue';
import StopIcon from '@/components/svg/StopIcon.vue';
import UploadIcon from '@/components/svg/UploadIcon.vue';
import WaveformIcon from '@/components/svg/WaveformIcon.vue';
import FolderIcon from '@/components/svg/FolderIcon.vue';
import UserIcon from '@/components/svg/UserIcon.vue';

const props = defineProps<{
  agents: string[];

  initialAgent?: string;

  initialProvider?: string;

  defaultAgent?: string;
  providers: ApiProviderSummaryDto[];

  projects?: ApiProjectDto[];

  project?: string | null;
  status?: ChatStatus;
  streaming?: boolean;
}>();

const emit = defineEmits<{
  (e: 'submit', payload: { content: string; agent: string; provider: string; images: string[]; project: string | null }): void;
  (e: 'project-change', project: string | null): void;

  (e: 'provider-change' | 'content-change', value: string): void;
  (e: 'stop'): void;
}>();

const { t } = useI18n();
const alertStore = useAlertStore();

const statusSpec = computed(() => CHAT_STATUS[props.status ?? 'idle']);
const statusClass = computed(() => statusSpec.value.dot);
const statusLabel = computed(() => (statusSpec.value.label ? t(statusSpec.value.label) : ''));

const inputRef = ref<HTMLDivElement | null>(null);
const imageInputRef = ref<HTMLInputElement | null>(null);
const cameraInputRef = ref<HTMLInputElement | null>(null);
const hasContent = ref(false);

interface Attachment {
  id: number;
  name: string;
  dataUri: string;
  status: 'reading' | 'ready' | 'error';
  file: File;
}
let nextAttachmentId = 0;
const images = ref<Attachment[]>([]);
const dragging = ref(false);
const readyImages = computed(() => images.value.filter((image) => image.status === 'ready'));
const canSend = computed(() => hasContent.value || readyImages.value.length > 0);
const selectedAgent = ref('');

const selectedProject = ref('');
const selectedProvider = ref('');

const agentChosen = ref(false);

const providerChosen = ref(false);

const { sops, load: loadSops } = useSopList();
const { skills, load: loadSkills } = useSkillList();
watch(sops, () => refreshSlash());
watch(skills, () => refreshSlash());

const speech = useSpeechAvailability();
void speech.load();
const micStreams = canStream();
const micAvailable = computed(() => speech.available.value && (micStreams || canRecord()));
const voice = useVoiceStream((text, _truncated, mode) => (mode === 'wake' ? submitTranscript(text) : insertTranscript(text)));
const recorder = useRecorder(insertTranscript);
const micErrorKey = computed(() => (micStreams ? voice.errorKey.value : recorder.errorKey.value));
const isRecording = computed(() => (micStreams ? voice.isListening.value : recorder.isRecording.value));
const isTranscribing = computed(() => (micStreams ? voice.isBusy.value : recorder.isTranscribing.value));

const WARNING_MIC_KEYS = new Set(['chat.micEmpty', 'chat.voiceNoWakeWord', 'chat.voiceWakeTimeout']);
watch(
  micErrorKey,
  (key) => {
    if (!key) {
      return;
    }
    const level = WARNING_MIC_KEYS.has(key) ? 'warning' : 'error';
    alertStore.addItem({ level, message: t(key) });
    if (micStreams) {
      voice.clearError();
    } else {
      recorder.clearError();
    }
  },
  { flush: 'post' },
);
const micLabel = computed(() => {
  if (isRecording.value) {
    return t('chat.micStop');
  }
  if (isTranscribing.value) {
    return t(micStreams && voice.state.value === 'stopping' ? 'chat.micTranscribing' : 'chat.micConnecting');
  }
  return t('chat.micStart');
});

const voiceOn = computed(() => voice.mode.value === 'wake' && voice.isOn.value);
const voiceConnecting = computed(() => voiceOn.value && voice.state.value === 'connecting');
const voiceListening = computed(() => voice.isListening.value);
const voiceClass = computed(() => {
  if (voiceListening.value) {
    return 'btn-error';
  }
  return voiceOn.value ? 'btn-secondary' : 'btn-ghost';
});
const voiceLabel = computed(() => {
  if (!voiceOn.value) {
    return t('chat.voiceStart');
  }
  return t(voiceListening.value ? 'chat.voiceListening' : 'chat.voiceArmed');
});

function toggleVoice() {
  void voice.toggleWake();
}

function toggleRecording() {
  void (micStreams ? voice.toggle() : recorder.toggle());
}

const slashEntries = ref<SlashEntry[]>([]);
const slashIndex = ref(0);

const composing = ref(false);

watch(
  () => [props.agents, props.defaultAgent, props.initialAgent] as const,
  ([agents, defaultAgent, initialAgent]) => {
    if (agentChosen.value && agents.includes(selectedAgent.value)) {
      return;
    }
    const preferred = firstOnOffer(agents, initialAgent) ?? firstOnOffer(agents, defaultAgent) ?? agents[0];
    selectedAgent.value = preferred ?? '';
  },
  { immediate: true },
);

function firstOnOffer(agents: string[], name?: string): string | undefined {
  return name && agents.includes(name) ? name : undefined;
}

function chooseAgent(agent: string) {
  agentChosen.value = true;
  selectedAgent.value = agent;
}

function pickAgent(agent: string) {
  closeDropdown();
  chooseAgent(agent);
}

function pickProvider(name: string) {
  closeDropdown();
  providerChosen.value = true;
  selectedProvider.value = name;
  emit('provider-change', name);
}

function closeDropdown() {
  (document.activeElement as HTMLElement | null)?.blur();
}

function pickProject(id: string) {
  closeDropdown();
  chooseProject(id);
}

const projectButtonLabel = computed(() => {
  return (props.projects ?? []).find((project) => project.id === selectedProject.value)?.project_name ?? t('chat.noProject');
});

const projectTitle = computed(() => {
  const project = (props.projects ?? []).find((candidate) => candidate.id === selectedProject.value);
  return project?.project_path ? projectPathLabel(project.project_path) : t('chat.noProjectHint');
});

function chooseProject(id: string) {
  selectedProject.value = id;
  emit('project-change', id || null);
}

watch(
  () => props.project,
  (project) => {
    if (project !== undefined) {
      selectedProject.value = project ?? '';
    }
  },
  { immediate: true },
);

watch(
  () => props.projects,
  (projects) => {
    if (selectedProject.value && !(projects ?? []).some((project) => project.id === selectedProject.value)) {
      selectedProject.value = '';
    }
  },
);

watch(selectedProject, () => closeMention());

watch(
  () => [props.providers, props.initialProvider] as const,
  ([providers, initialProvider]) => {
    const names = providers.map((p) => providerDisplayName(p));

    if (providerChosen.value && names.includes(selectedProvider.value)) {
      return;
    }
    const preferred = firstOnOffer(names, initialProvider) ?? names[0];
    selectedProvider.value = preferred ?? '';
  },
  { immediate: true },
);

function rawText(el: HTMLElement | null): string {
  if (!el) {
    return '';
  }
  const editable = el as unknown as { innerText?: string; textContent: string | null };
  return editable.innerText ?? editable.textContent ?? '';
}

function readText(el: HTMLElement | null): string {
  return rawText(el).trim();
}

function slashQuery(): string | null {
  const el = inputRef.value;
  if (!el) {
    return null;
  }
  const editable = el as unknown as { innerText?: string; textContent: string | null };
  const raw = editable.innerText ?? editable.textContent ?? '';
  if (!raw.startsWith('/') || /\s/.test(raw)) {
    return null;
  }
  return raw;
}

function refreshSlash() {
  const query = composing.value ? null : slashQuery();
  if (query === null) {
    closeSlash();
    return;
  }

  const entries = buildSlashEntries(query, sops.value, (key) => t(key), skills.value);
  slashEntries.value = entries;

  slashIndex.value = Math.min(slashIndex.value, Math.max(0, entries.length - 1));
}

function closeSlash() {
  slashEntries.value = [];
  slashIndex.value = 0;
}

function completeSlash(index: number) {
  const entry = slashEntries.value[index];
  if (!entry || !inputRef.value) {
    closeSlash();
    return;
  }

  const text = `${entry.name} `;
  inputRef.value.textContent = text;
  const range = document.createRange();
  range.selectNodeContents(inputRef.value);
  range.collapse(false);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);

  hasContent.value = true;
  closeSlash();
}

function moveSlash(delta: number) {
  const count = slashEntries.value.length;
  if (count === 0) {
    return;
  }
  slashIndex.value = (slashIndex.value + delta + count) % count;
}

const fileEntries = ref<WorkspaceEntry[]>([]);
const fileIndex = ref(0);

let mention: MentionQuery | null = null;
let mentionTimer: ReturnType<typeof setTimeout> | undefined;

let mentionRequest = 0;
const MENTION_DEBOUNCE_MS = 120;
const MENTION_LIMIT = 50;

function textBeforeCaret(): string | null {
  const el = inputRef.value;
  const selection = window.getSelection();
  if (!el || !selection || selection.rangeCount === 0) {
    return null;
  }
  const range = selection.getRangeAt(0);
  if (!el.contains(range.startContainer)) {
    return null;
  }
  const before = range.cloneRange();
  before.selectNodeContents(el);
  before.setEnd(range.startContainer, range.startOffset);
  return fragmentText(before.cloneContents());
}

function fragmentText(fragment: DocumentFragment): string {
  let text = '';
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      text += node.textContent ?? '';
      return;
    }
    if (node.nodeName === 'BR') {
      text += '\n';
      return;
    }
    if (node.nodeName === 'DIV' || node.nodeName === 'P') {
      if (text && !text.endsWith('\n')) {
        text += '\n';
      }
    }
    node.childNodes.forEach(walk);
  };
  fragment.childNodes.forEach(walk);
  return text;
}

function closeMention() {
  fileEntries.value = [];
  fileIndex.value = 0;
  mention = null;
  mentionRequest += 1;
  if (mentionTimer) {
    clearTimeout(mentionTimer);
    mentionTimer = undefined;
  }
}

async function loadMention(query: string) {
  const request = mentionRequest;
  try {
    const entries = await completeWorkspace(query, MENTION_LIMIT, selectedProject.value || undefined);
    if (request !== mentionRequest) {
      return;
    }
    fileEntries.value = entries;
    fileIndex.value = Math.min(fileIndex.value, Math.max(0, entries.length - 1));
  } catch {
    if (request === mentionRequest) {
      fileEntries.value = [];
    }
  }
}

function refreshMention() {
  if (composing.value || slashEntries.value.length > 0) {
    closeMention();
    return;
  }
  const before = textBeforeCaret();
  const found = before === null ? null : mentionQuery(before);
  if (!found) {
    closeMention();
    return;
  }
  mention = found;
  mentionRequest += 1;
  if (mentionTimer) {
    clearTimeout(mentionTimer);
  }
  mentionTimer = setTimeout(() => {
    mentionTimer = undefined;
    void loadMention(found.query);
  }, MENTION_DEBOUNCE_MS);
}

function completeMention(index: number) {
  const entry = fileEntries.value[index];
  const el = inputRef.value;
  const before = el ? textBeforeCaret() : null;
  if (!entry || !mention || !el || before === null) {
    closeMention();
    return;
  }
  const isDirectory = entry.type === 'dir';
  const replacement = `@${entry.path}${isDirectory ? '/' : ' '}`;
  const text = rawText(el);
  const start = mention.start;
  const end = start + 1 + mention.query.length;

  const next = text.slice(0, start) + replacement + text.slice(end);
  const caret = start + replacement.length;
  el.textContent = next;
  placeCaret(el, caret);
  hasContent.value = next.trim() !== '';
  if (isDirectory) {
    refreshMention();
  } else {
    closeMention();
  }
}

function placeCaret(el: HTMLElement, offset: number) {
  const range = document.createRange();
  const node = el.firstChild;
  if (node && node.nodeType === Node.TEXT_NODE) {
    range.setStart(node, Math.min(offset, node.textContent?.length ?? 0));
    range.collapse(true);
  } else {
    range.selectNodeContents(el);
    range.collapse(false);
  }
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

function moveMention(delta: number) {
  const count = fileEntries.value.length;
  if (count === 0) {
    return;
  }
  fileIndex.value = (fileIndex.value + delta + count) % count;
}

function handleBlur() {
  closeSlash();
  closeMention();
}

function handleCompositionStart() {
  composing.value = true;
  closeSlash();
  closeMention();
}

function handleCompositionEnd() {
  composing.value = false;
  refreshSlash();
  refreshMention();
}

function handleInput() {
  hasContent.value = readText(inputRef.value) !== '';
  emit('content-change', rawText(inputRef.value));
  refreshSlash();
  refreshMention();
}

function handleKeydown(e: KeyboardEvent) {
  if (fileEntries.value.length > 0) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveMention(1);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveMention(-1);
      return;
    }
    if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      completeMention(fileIndex.value);
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      closeMention();
      return;
    }
  }

  if (slashEntries.value.length > 0) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveSlash(1);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveSlash(-1);
      return;
    }
    if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      completeSlash(slashIndex.value);
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      closeSlash();
      return;
    }
  }

  if (e.key === 'Enter' && !e.shiftKey && !isTouchPrimaryInput()) {
    e.preventDefault();
    submit();
  }
}

function handlePaste(e: ClipboardEvent) {
  const pasted = clipboardImages(e.clipboardData ?? null);
  if (pasted.length > 0) {
    e.preventDefault();
    void addFiles(pasted);
    return;
  }
  e.preventDefault();
  const text = e.clipboardData?.getData('text/plain');
  if (!text || !inputRef.value) {
    return;
  }
  document.execCommand('insertHTML', false, pastedHtml(text));
  handleInput();
}

function pastedHtml(text: string): string {
  const escaped = text.replace(/\r\n?/g, '\n').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return escaped.split('\n').join('<br>');
}

function insertTranscript(text: string) {
  const el = inputRef.value;
  if (!el) {
    return;
  }
  const existing = readText(el);
  el.textContent = existing ? `${existing} ${text}` : text;
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  hasContent.value = true;
  refreshSlash();
  el.focus();
}

function submitTranscript(text: string) {
  if (!inputRef.value) {
    return;
  }
  inputRef.value.textContent = text;
  hasContent.value = true;
  closeSlash();
  closeMention();
  submit();
  clear();
}

function addFiles(files: File[]): Promise<void>[] {
  const loads: Promise<void>[] = [];
  for (const file of files) {
    if (images.value.length >= IMAGE_MAX_PER_MESSAGE) {
      break;
    }
    if (!IMAGE_TYPES.has(file.type)) {
      alertStore.addItem({ level: 'error', message: t('chat.imageUnsupported') });
      continue;
    }
    const attachment: Attachment = { id: (nextAttachmentId += 1), name: file.name || 'image', dataUri: '', status: 'reading', file };
    images.value.push(attachment);
    loads.push(loadAttachment(attachment.id));
  }
  return loads;
}

function tileOf(id: number): Attachment | undefined {
  return images.value.find((image) => image.id === id);
}

async function loadAttachment(id: number) {
  const tile = tileOf(id);
  if (!tile) {
    return;
  }
  tile.status = 'reading';
  tile.dataUri = '';
  try {
    const dataUri = await shrinkImage(tile.file);
    const current = tileOf(id);
    if (!current) {
      return;
    }
    if (dataUriBytes(dataUri) > IMAGE_MAX_BYTES) {
      current.status = 'error';
      alertStore.addItem({ level: 'error', message: t('chat.imageTooLarge') });
      return;
    }
    current.dataUri = dataUri;
    current.status = 'ready';
  } catch (error) {
    const current = tileOf(id);
    if (!current) {
      return;
    }
    current.status = 'error';
    const name = (error as { name?: string } | null)?.name;
    alertStore.addItem({ level: 'error', message: t(name === 'NotReadableError' ? 'chat.imageUnreadable' : 'chat.imageReadError') });
  }
}

function retryImage(index: number) {
  const attachment = images.value[index];
  if (attachment) {
    void loadAttachment(attachment.id);
  }
}

async function pickImages(event: Event) {
  const input = event.target as HTMLInputElement;

  const loads = addFiles(Array.from(input.files ?? []));
  try {
    await Promise.allSettled(loads);
  } finally {
    input.value = '';
  }
}

function onDragOver(event: DragEvent) {
  if (!event.dataTransfer) {
    return;
  }
  event.dataTransfer.dropEffect = 'copy';
  dragging.value = true;
}

function onDragLeave(event: DragEvent) {
  const container = event.currentTarget as HTMLElement | null;
  if (container && event.relatedTarget instanceof Node && container.contains(event.relatedTarget)) {
    return;
  }
  dragging.value = false;
}

function onDrop(event: DragEvent) {
  dragging.value = false;
  const files = droppedImages(event.dataTransfer);
  if (files.length > 0) {
    void addFiles(files);
  }
}

function removeImage(index: number) {
  images.value.splice(index, 1);
}

function submit() {
  const content = readText(inputRef.value);
  if (!content && readyImages.value.length === 0) {
    return;
  }
  emit('submit', { content, agent: selectedAgent.value, provider: selectedProvider.value, images: readyImages.value.map((image) => image.dataUri), project: selectedProject.value || null });
}

function clear() {
  if (inputRef.value) {
    inputRef.value.innerHTML = '';
  }
  hasContent.value = false;
  images.value = [];
  closeSlash();
  closeMention();
}

function setText(text: string) {
  const el = inputRef.value;
  if (!el) {
    return;
  }
  el.textContent = text;
  hasContent.value = readText(el) !== '';
  closeSlash();
  closeMention();
}

function getText(): string {
  return rawText(inputRef.value);
}

onMounted(() => {
  void loadSops();
  void loadSkills();
});

defineExpose({ inputRef, clear, setText, getText });
</script>
