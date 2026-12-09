<template>
  <div class="space-y-4">
    <DataToolbar>
      <p class="text-base-content/70 max-w-md text-xs">{{ t('skills.hint') }}</p>
      <template #actions>
        <button v-if="canManage" data-testid="skills-upload" class="btn btn-primary btn-sm" :disabled="uploading" @click="pickFile">
          <span v-if="uploading" class="loading loading-spinner loading-xs"></span>
          {{ uploading ? t('skills.uploading') : t('skills.upload') }}
        </button>
      </template>
    </DataToolbar>

    <input ref="fileInput" data-testid="skills-file-input" type="file" accept=".zip,application/zip" class="hidden" @change="onFileChosen" />

    <div v-if="uploading" class="bg-base-200/60 border-base-300 rounded-box border p-3">
      <progress class="progress progress-primary w-full" :value="uploadPercent" max="100"></progress>
      <p class="text-base-content/70 pt-1 text-xs">{{ t('skills.uploadProgress', { percent: uploadPercent }) }}</p>
    </div>

    <DataListPanel :loading="loading" :loading-label="t('skills.loading')" :empty="skills.length === 0" :empty-title="t('skills.empty')" :empty-description="t('skills.emptyDesc')">
      <div class="scrollbar-thin table-scroll overflow-x-auto">
        <table class="table table-pin-rows w-full whitespace-nowrap">
          <thead>
            <tr>
              <th>{{ t('skills.name') }}</th>
              <th>{{ t('skills.descriptionColumn') }}</th>
              <th>{{ t('skills.version') }}</th>
              <th>{{ t('skills.size') }}</th>
              <th>{{ t('skills.updated') }}</th>
              <th class="bg-base-200 sticky right-0 text-right">{{ t('skills.actions') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="skill in skills" :key="skill.name" :data-testid="`skill-row-${skill.name}`">
              <td class="font-mono font-medium" :data-testid="`skill-name-${skill.name}`">{{ skill.name }}</td>
              <td class="text-base-content/70 max-w-xs truncate">{{ skill.description || '—' }}</td>
              <td class="text-base-content/70">{{ skill.version || '—' }}</td>
              <td class="text-base-content/70">{{ formatSize(skill.size_bytes ?? 0) }}</td>
              <td class="text-base-content/70">{{ formatDateTime(skill.updated_at) }}</td>
              <td class="bg-base-200 sticky right-0 text-right">
                <div class="flex items-center justify-end gap-1">
                  <span v-if="installed.has(skill.name ?? '')" data-testid="skill-installed" class="badge badge-success badge-sm">{{ t('skills.installed') }}</span>
                  <button v-else :data-testid="`skill-install-${skill.name}`" class="btn btn-ghost btn-xs" :disabled="busy === skill.name" @click="install(skill)">
                    <span v-if="busy === skill.name" class="loading loading-spinner loading-xs"></span>
                    {{ t('skills.install') }}
                  </button>
                  <RowActionsMenu v-if="canManage">
                    <li>
                      <button class="text-error" :data-testid="`skill-delete-${skill.name}`" @click="deleteTarget = skill">{{ t('skills.delete') }}</button>
                    </li>
                  </RowActionsMenu>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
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
import { installSkill, listInstalledSkills, uploadSkillArchive } from '@/api-client/skills';
import DataListPanel from '@/components/DataListPanel.vue';
import DataToolbar from '@/components/DataToolbar.vue';
import FormModal from '@/components/FormModal.vue';
import RowActionsMenu from '@/components/RowActionsMenu.vue';
import { useAlertStore } from '@/stores/alertStore';
import { formatDateTime } from '@/utils/datetime';
import { formatSize } from '@/config/workspace';
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';

const { t } = useI18n();
const alertStore = useAlertStore();

const skills = ref<ApiSkillDto[]>([]);
const installed = ref<Set<string>>(new Set());
const canManage = ref(false);
const loading = ref(true);
const busy = ref('');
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
    alertStore.addItem({ level: 'error', message: t('skills.loadError') });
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
    alertStore.addItem({ level: 'error', message: (error as Error).message || t('skills.installError') });
  } finally {
    busy.value = '';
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
    alertStore.addItem({ level: 'error', message: (error as Error).message || t('skills.uploadError') });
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
    alertStore.addItem({ level: 'error', message: t('skills.deleteError') });
    return;
  }
  skills.value = skills.value.filter((skill) => skill.name !== target.name);
  alertStore.addItem({ level: 'success', message: t('skills.deleted') });
}

onMounted(load);
</script>
