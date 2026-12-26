import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia, type Pinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAlertStore } from '@/stores/alertStore';
import { i18n } from '@/i18n';
import DevicePage from './DevicePage.vue';

const api = vi.hoisted(() => ({ getDevices: vi.fn(), patchDevicesByUuid: vi.fn(), deleteDevicesByUuid: vi.fn() }));

vi.mock('@/api', () => api);

const phone = { id: 'row-1', device_id: '11111111-2222-4333-8444-555555555555', name: 'Pixel', last_seen_at: '2026-05-01T00:00:01Z', created_at: '2026-04-05T06:07:08Z' };
const laptop = { id: 'row-2', device_id: 'aaaaaaaa-2222-4333-8444-555555555555', name: '', last_seen_at: null, created_at: '2026-04-06T06:07:08Z' };

let pinia: Pinia;

async function mountPage() {
  const wrapper = mount(DevicePage, { global: { plugins: [i18n, pinia] }, attachTo: document.body });
  await flushPromises();
  return wrapper;
}

async function openRowAction(wrapper: Awaited<ReturnType<typeof mountPage>>, label: string) {
  await wrapper.get('[data-testid="row-actions-button"]').trigger('click');
  const item = Array.from(document.body.querySelectorAll('[data-testid="row-actions-menu"] li button')).find((button) => button.textContent?.trim() === label) as HTMLButtonElement;
  item.click();
  await flushPromises();
}

describe('DevicePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    document.body.innerHTML = '';
    pinia = createPinia();
    setActivePinia(pinia);
  });

  it('lists the devices with a dash for the missing fields', async () => {
    api.getDevices.mockResolvedValue({ data: [phone, laptop], error: undefined });

    const wrapper = await mountPage();

    expect(wrapper.get('[data-testid="device-row-11111111-2222-4333-8444-555555555555"]').text()).toContain('Pixel');
    expect(wrapper.get('[data-testid="device-row-aaaaaaaa-2222-4333-8444-555555555555"]').text()).toContain('—');
  });

  it('shows the empty state when there are no devices', async () => {
    api.getDevices.mockResolvedValue({ data: [], error: undefined });

    const wrapper = await mountPage();

    expect(wrapper.text()).toContain('No devices found.');
  });

  it('renames a device with its device_id in the path', async () => {
    api.getDevices.mockResolvedValue({ data: [phone], error: undefined });
    api.patchDevicesByUuid.mockResolvedValue({ data: { ...phone, name: 'Work phone' }, error: undefined });

    const wrapper = await mountPage();
    await openRowAction(wrapper, 'Rename');
    await wrapper.get('#device-form-name').setValue('Work phone');
    await wrapper.get('[data-testid="form-modal"] .btn-primary').trigger('click');
    await flushPromises();

    expect(api.patchDevicesByUuid).toHaveBeenCalledWith({ path: { uuid: phone.device_id }, body: { name: 'Work phone' } });
    expect(api.getDevices).toHaveBeenCalledTimes(2);
  });

  it('does not rename when the name is blank', async () => {
    api.getDevices.mockResolvedValue({ data: [phone], error: undefined });

    const wrapper = await mountPage();
    await openRowAction(wrapper, 'Rename');
    await wrapper.get('#device-form-name').setValue('  ');
    await wrapper.get('[data-testid="form-modal"] .btn-primary').trigger('click');
    await flushPromises();

    expect(api.patchDevicesByUuid).not.toHaveBeenCalled();
    expect(useAlertStore().alertList.at(-1)?.level).toBe('warning');
  });

  it('deletes a device after the confirmation', async () => {
    api.getDevices.mockResolvedValue({ data: [phone], error: undefined });
    api.deleteDevicesByUuid.mockResolvedValue({ data: undefined, error: undefined });

    const wrapper = await mountPage();
    await openRowAction(wrapper, 'Delete');
    await wrapper.get('[data-testid="form-modal"] .btn-error').trigger('click');
    await flushPromises();

    expect(api.deleteDevicesByUuid).toHaveBeenCalledWith({ path: { uuid: phone.device_id } });
    expect(api.getDevices).toHaveBeenCalledTimes(2);
  });

  it('reports a failed load through the alert store', async () => {
    api.getDevices.mockResolvedValue({ data: undefined, error: { code: 'INTERNAL' } });

    await mountPage();

    expect(useAlertStore().alertList.at(-1)?.level).toBe('error');
  });
});
