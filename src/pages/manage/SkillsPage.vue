<template>
  <div class="space-y-4">
    <DataToolbar>
      <p class="text-base-content/70 max-w-md text-xs">{{ t('skills.hint') }}</p>
      <template #actions>
        <button data-testid="skills-refresh" class="btn btn-ghost btn-sm btn-square" :aria-label="t('skills.refresh')" :disabled="loading" @click="load">
          <RefreshIcon class="h-4 w-4" />
        </button>
        <button v-if="canManage" data-testid="skills-upload" class="btn btn-primary btn-sm" :disabled="uploading" @click="pickFile">
          <span v-if="uploading" class="loading loading-spinner loading-xs"></span>
          <UploadIcon v-else class="h-4 w-4" />
          {{ uploading ? t('skills.uploading') : t('skills.upload') }}
        </button>
      </template>
    </DataToolbar>

    <input ref="fileInput" data-testid="skills-file-input" type="file" accept=".zip,application/zip" class="hidden" @change="onFileChosen" />

    <div v-if="uploading" class="bg-base-200/60 border-base-300 rounded-box border p-3">
      <progress class="progress progress-primary w-full" :value="uploadPercent" max="100"></progress>
      <p class="text-base-content/70 pt-1 text-xs">{{ t('skills.uploadProgress', { percent: uploadPercent }) }}</p>
    </div>

    <DataListPanel
      :loading="loading"
      :loading-label="t('skills.loading')"
      :empty="skills.length === 0"
      :empty-title="t('skills.empty')"
      :empty-description="t('skills.emptyDesc')"
      :empty-action-label="canManage ? t('skills.upload') : undefined"
      empty-action-id="skills-empty-upload"
      @create="pickFile"
    >
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="skills-grid">
        <div v-for="skill in skills" :key="skill.name" :data-testid="`skill-row-${skill.name}`" class="card bg-base-200 border-base-300 hover:border-primary/40 border transition-colors">
          <div class="card-body gap-3 p-4">
            <div class="flex items-start gap-3">
              <span class="bg-primary/10 text-primary rounded-box flex h-10 w-10 shrink-0 items-center justify-center">
                <BoltIcon class="h-5 w-5" />
              </span>

              <div class="min-w-0 flex-1">
                <p class="truncate font-mono font-medium" :data-testid="`skill-name-${skill.name}`">{{ skill.name }}</p>
                <div class="text-base-content/60 mt-1 flex flex-wrap items-center gap-2 text-xs">
                  <span v-if="skill.version" class="badge badge-ghost badge-sm font-mono">v{{ skill.version }}</span>
                  <span>{{ formatSize(skill.size_bytes ?? 0) }}</span>
                  <span>{{ formatDateTime(skill.updated_at) }}</span>
                </div>
              </div>

              <RowActionsMenu>
                <li>
                  <button :data-testid="`skill-download-${skill.name}`" :disabled="downloading === skill.name" @click="download(skill)">
                    <span v-if="downloading === skill.name" class="loading loading-spinner loading-xs"></span>
                    <DownloadIcon v-else class="h-4 w-4" />
                    {{ t('skills.downloadZip') }}
                  </button>
                </li>
                <li v-if="canManage">
                  <button class="text-error" :data-testid="`skill-delete-${skill.name}`" @click="deleteTarget = skill">{{ t('skills.delete') }}</button>
                </li>
              </RowActionsMenu>
            </div>

            <p class="text-base-content/70 scrollbar-thin max-h-24 min-h-10 overflow-y-auto text-sm whitespace-pre-wrap break-words">{{ skill.description || '—' }}</p>

            <div class="mt-auto flex items-center justify-end gap-2">
              <template v-if="installed.has(skill.name ?? '')">
                <span :data-testid="`skill-installed-${skill.name}`" class="badge badge-success badge-sm gap-1">
                  <CheckIcon class="h-3 w-3" />
                  {{ t('skills.installed') }}
                </span>
                <button :data-testid="`skill-uninstall-${skill.name}`" class="btn btn-ghost btn-sm" :disabled="busy === skill.name" @click="uninstall(skill)">
                  <span v-if="busy === skill.name" class="loading loading-spinner loading-xs"></span>
                  <TrashIcon v-else class="h-4 w-4" />
                  {{ t('skills.uninstall') }}
                </button>
              </template>
              <button v-else :data-testid="`skill-install-${skill.name}`" class="btn btn-primary btn-sm" :disabled="busy === skill.name" @click="install(skill)">
                <span v-if="busy === skill.name" class="loading loading-spinner loading-xs"></span>
                <DownloadIcon v-else class="h-4 w-4" />
                {{ t('skills.install') }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </DataListPanel>

    <FormModal
      v-if="deleteTarget"
      :title="t('skills.deleteTitle')"
      :description="t('skills.deleteConfirm', { name: deleteTarget.name ?? '' })"
      confirm-class="btn-error"
      :confirm-label="t('skills.delete')"
      :cancel-label="t('skills.cancel')"
      :saving="deleting"
      @cancel="deleteTarget = null"
      @confirm="removeSkill"
    />
  </div>
</template>

<script setup lang="ts">
import type { ApiSkillDto } from '@/api';
import { deleteSkillsByName, getSkills } from '@/api';
import { downloadSkillArchive, installSkill, listInstalledSkills, removeInstalledSkill, uploadSkillArchive } from '@/api-client/skills';
import DataListPanel from '@/components/DataListPanel.vue';
import DataToolbar from '@/components/DataToolbar.vue';
import FormModal from '@/components/FormModal.vue';
import RowActionsMenu from '@/components/RowActionsMenu.vue';
import BoltIcon from '@/components/svg/BoltIcon.vue';
import CheckIcon from '@/components/svg/CheckIcon.vue';
import DownloadIcon from '@/components/svg/DownloadIcon.vue';
import RefreshIcon from '@/components/svg/RefreshIcon.vue';
import TrashIcon from '@/components/svg/TrashIcon.vue';
import UploadIcon from '@/components/svg/UploadIcon.vue';
import { useApiError } from '@/composables/useApiError';
import { formatSize } from '@/config/workspace';
import { useAlertStore } from '@/stores/alertStore';
import { formatDateTime } from '@/utils/datetime';
import { saveBlob } from '@/utils/download';
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';

const { t } = useI18n();
const alertStore = useAlertStore();
const apiError = useApiError();

const skills = ref<ApiSkillDto[]>([]);
const installed = ref<Set<string>>(new Set());
const canManage = ref(false);
const loading = ref(true);
const busy = ref('');
const downloading = ref('');
const deleting = ref(false);
const deleteTarget = ref<ApiSkillDto | null>(null);
const uploading = ref(false);
const uploadPercent = ref(0);
const fileInput = ref<HTMLInputElement | null>(null);

async function load() {
  loading.value = true;
  const [result, installedSkills] = await Promise.all([getSkills(), listInstalledSkills().catch(() => [])]);
  loading.value = false;

  if (result.error || !result.data) {
    skills.value = [];
    alertStore.addItem({ level: 'error', message: apiError(result.error, 'skills.loadError') });
    return;
  }

  skills.value = result.data.items ?? [];
  canManage.value = result.data.can_manage === true;
  installed.value = new Set(installedSkills.map((skill) => skill.name));
}

async function install(skill: ApiSkillDto) {
  const name = skill.name ?? '';
  if (!name) {
    return;
  }
  busy.value = name;
  try {
    await installSkill(name);
    installed.value = new Set([...installed.value, name]);
    alertStore.addItem({ level: 'success', message: t('skills.installedMessage', { name }) });
  } catch (error) {
    alertStore.addItem({ level: 'error', message: apiError(error, 'skills.installError') });
  } finally {
    busy.value = '';
  }
}

async function uninstall(skill: ApiSkillDto) {
  const name = skill.name ?? '';
  if (!name) {
    return;
  }
  busy.value = name;
  try {
    await removeInstalledSkill(name);
    const next = new Set(installed.value);
    next.delete(name);
    installed.value = next;
    alertStore.addItem({ level: 'success', message: t('skills.uninstalledMessage', { name }) });
  } catch (error) {
    alertStore.addItem({ level: 'error', message: apiError(error, 'skills.uninstallError') });
  } finally {
    busy.value = '';
  }
}

async function download(skill: ApiSkillDto) {
  const name = skill.name ?? '';
  if (!name) {
    return;
  }
  downloading.value = name;
  try {
    const file = await downloadSkillArchive(name);
    saveBlob(file.blob, file.filename);
  } catch (error) {
    alertStore.addItem({ level: 'error', message: apiError(error, 'skills.downloadError') });
  } finally {
    downloading.value = '';
  }
}

function pickFile() {
  fileInput.value?.click();
}

async function onFileChosen(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) {
    return;
  }
  if (!file.name.toLowerCase().endsWith('.zip')) {
    alertStore.addItem({ level: 'warning', message: t('skills.notAZip') });
    return;
  }

  uploading.value = true;
  uploadPercent.value = 0;
  try {
    await uploadSkillArchive(file, ({ loaded, total }) => {
      uploadPercent.value = total > 0 ? Math.round((loaded / total) * 100) : 0;
    });
    alertStore.addItem({ level: 'success', message: t('skills.uploaded') });
    await load();
  } catch (error) {
    alertStore.addItem({ level: 'error', message: apiError(error, 'skills.uploadError') });
  } finally {
    uploading.value = false;
  }
}

async function removeSkill() {
  const target = deleteTarget.value;
  if (!target?.name) {
    return;
  }
  deleting.value = true;
  const { error } = await deleteSkillsByName({ path: { name: target.name } });
  deleting.value = false;
  deleteTarget.value = null;

  if (error) {
    alertStore.addItem({ level: 'error', message: apiError(error, 'skills.deleteError') });
    return;
  }
  skills.value = skills.value.filter((skill) => skill.name !== target.name);
  alertStore.addItem({ level: 'success', message: t('skills.deleted') });
}

onMounted(load);
</script>
