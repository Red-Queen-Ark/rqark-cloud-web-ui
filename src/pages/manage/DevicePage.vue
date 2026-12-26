<template>
  <div data-testid="device-page" class="space-y-4">
    <DataToolbar>
      <p class="text-base-content/70 max-w-md text-xs">{{ t('devices.hint') }}</p>

      <template #actions>
        <button id="device-page-refresh-btn" class="btn btn-ghost btn-sm btn-square" :aria-label="t('devices.refresh')" @click="load">
          <RefreshIcon class="h-4 w-4" />
        </button>
      </template>
    </DataToolbar>

    <DataListPanel :loading="loading" :loading-label="t('devices.loading')" :empty="devices.length === 0" :empty-title="t('devices.empty')" :empty-description="t('devices.emptyDesc')">
      <div class="scrollbar-thin table-scroll overflow-x-auto">
        <table class="table table-pin-rows w-full whitespace-nowrap">
          <thead>
            <tr>
              <th>{{ t('devices.name') }}</th>
              <th>{{ t('devices.deviceId') }}</th>
              <th>{{ t('devices.lastSeen') }}</th>
              <th>{{ t('devices.created') }}</th>
              <th class="bg-base-200 sticky right-0 text-right">{{ t('devices.actions') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="device in devices" :key="device.device_id" :data-testid="`device-row-${device.device_id}`">
              <td>
                <span class="font-medium">{{ device.name || '—' }}</span>
              </td>
              <td>
                <span class="font-mono text-xs">{{ device.device_id }}</span>
              </td>
              <td class="text-base-content/70">{{ formatDateTime(device.last_seen_at) }}</td>
              <td class="text-base-content/70">{{ formatDateTime(device.created_at) }}</td>
              <td class="bg-base-200 sticky right-0 text-right">
                <div class="flex items-center justify-end gap-1">
                  <RowActionsMenu>
                    <li>
                      <button @click="openRename(device)">{{ t('devices.rename') }}</button>
                    </li>
                    <li>
                      <button class="text-error" @click="deleteTarget = device">{{ t('devices.delete') }}</button>
                    </li>
                  </RowActionsMenu>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </DataListPanel>

    <FormModal v-if="renameTarget" :title="t('devices.rename')" :confirm-label="t('devices.save')" :cancel-label="t('devices.cancel')" :saving="saving" @cancel="renameTarget = null" @confirm="saveRename">
      <label class="fieldset">
        <span class="fieldset-legend">{{ t('devices.name') }}</span>
        <input id="device-form-name" v-model="form.name" type="text" class="input w-full" maxlength="255" :placeholder="t('devices.namePlaceholder')" @keyup.enter="saveRename" />
      </label>
    </FormModal>

    <FormModal
      v-if="deleteTarget"
      :title="t('devices.delete')"
      :description="t('devices.deleteConfirm', { name: deleteTarget.name || deleteTarget.device_id || '' })"
      confirm-class="btn-error"
      :confirm-label="t('devices.delete')"
      :cancel-label="t('devices.cancel')"
      @cancel="deleteTarget = null"
      @confirm="removeDevice"
    />
  </div>
</template>

<script setup lang="ts">
import { deleteDevicesByUuid, getDevices, patchDevicesByUuid, type ApiDeviceDto, type ApiUpdateDeviceRequest } from '@/api';
import DataListPanel from '@/components/DataListPanel.vue';
import DataToolbar from '@/components/DataToolbar.vue';
import FormModal from '@/components/FormModal.vue';
import RowActionsMenu from '@/components/RowActionsMenu.vue';
import RefreshIcon from '@/components/svg/RefreshIcon.vue';
import { useApiError } from '@/composables/useApiError';
import { useAlertStore } from '@/stores/alertStore';
import { formatDateTime } from '@/utils/datetime';
import { onMounted, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';

const { t } = useI18n();
const alertStore = useAlertStore();
const apiError = useApiError();

const devices = ref<ApiDeviceDto[]>([]);
const loading = ref(false);
const saving = ref(false);
const renameTarget = ref<ApiDeviceDto | null>(null);
const deleteTarget = ref<ApiDeviceDto | null>(null);
const form = reactive({ name: '' });

async function load() {
  loading.value = true;
  const { data, error } = await getDevices();
  loading.value = false;

  if (error || !data) {
    devices.value = [];
    alertStore.addItem({ level: 'error', message: apiError(error, 'devices.loadError') });
    return;
  }

  devices.value = data;
}

function openRename(device: ApiDeviceDto) {
  renameTarget.value = device;
  form.name = device.name ?? '';
}

async function saveRename() {
  const name = form.name.trim();
  if (!name) {
    alertStore.addItem({ level: 'warning', message: t('devices.nameRequired') });
    return;
  }
  if (!renameTarget.value?.device_id) {
    return;
  }
  if (name === (renameTarget.value.name ?? '')) {
    renameTarget.value = null;
    return;
  }

  const body: ApiUpdateDeviceRequest = { name };
  saving.value = true;
  const { error } = await patchDevicesByUuid({ path: { uuid: renameTarget.value.device_id }, body });
  saving.value = false;

  if (error) {
    alertStore.addItem({ level: 'error', message: apiError(error, 'devices.saveError') });
    return;
  }

  renameTarget.value = null;
  alertStore.addItem({ level: 'success', message: t('devices.saved') });
  void load();
}

async function removeDevice() {
  if (!deleteTarget.value?.device_id) {
    return;
  }
  const { error } = await deleteDevicesByUuid({ path: { uuid: deleteTarget.value.device_id } });
  deleteTarget.value = null;

  if (error) {
    alertStore.addItem({ level: 'error', message: apiError(error, 'devices.saveError') });
    return;
  }

  alertStore.addItem({ level: 'success', message: t('devices.deleted') });
  void load();
}

onMounted(load);
</script>
