import { expect, test, type Page } from '@playwright/test';
import { boss, mockBackend, seedSession, type MockBackend, type MockDevice, type MockWrite } from '../support/mock-backend';
import { openRowActions } from '../support/row-actions';
import { waitForShellStyles } from '../support/styles';

const phone: MockDevice = {
  id: 'row-1',
  device_id: '11111111-2222-4333-8444-555555555555',
  name: 'Pixel',
  last_seen_at: '2026-05-01T00:00:01Z',
  created_at: '2026-04-05T06:07:08Z',
};

const unnamed: MockDevice = {
  id: 'row-2',
  device_id: 'aaaaaaaa-2222-4333-8444-555555555555',
  name: '',
  last_seen_at: null,
  created_at: '2026-04-06T06:07:08Z',
};

const TIMESTAMP = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;

function lastWrite(backend: MockBackend, method: string): MockWrite | undefined {
  return backend.writes.filter((write) => write.method === method).at(-1);
}

async function instantOf(page: Page, stamp: string): Promise<number> {
  return new Date(stamp.replace(' ', 'T')).getTime();
}

test('lists the devices, with a dash for the missing fields', async ({ page }) => {
  await mockBackend(page, { session: boss, devices: [phone, unnamed] });
  await seedSession(page);

  await page.goto('/en/manage/devices');
  await waitForShellStyles(page);

  const row = page.getByRole('row').filter({ hasText: 'Pixel' });
  await expect(row.getByRole('cell').nth(1)).toHaveText(phone.device_id);
  const seen = row.getByRole('cell').nth(2);
  await expect(seen).toHaveText(TIMESTAMP);
  expect(await instantOf(page, await seen.innerText())).toBe(new Date('2026-05-01T00:00:01Z').getTime());
  const created = row.getByRole('cell').nth(3);
  await expect(created).toHaveText(TIMESTAMP);
  expect(await instantOf(page, await created.innerText())).toBe(new Date('2026-04-05T06:07:08Z').getTime());

  const unnamedRow = page.getByRole('row').filter({ hasText: unnamed.device_id });
  await expect(unnamedRow.getByRole('cell').nth(0)).toHaveText('—');
  await expect(unnamedRow.getByRole('cell').nth(2)).toHaveText('—');
});

test('shows the empty state when no device has registered', async ({ page }) => {
  await mockBackend(page, { session: boss });
  await seedSession(page);

  await page.goto('/en/manage/devices');
  await waitForShellStyles(page);

  await expect(page.getByText('No devices found.')).toBeVisible();
});

test('renames a device, addressing it by its device_id', async ({ page }) => {
  const backend = await mockBackend(page, { session: boss, devices: [phone] });
  await seedSession(page);

  await page.goto('/en/manage/devices');
  await waitForShellStyles(page);

  const menu = await openRowActions(page, page.getByRole('row').filter({ hasText: 'Pixel' }));
  await menu.getByRole('button', { name: 'Rename' }).click();
  await expect(page.locator('#device-form-name')).toHaveValue('Pixel');

  await page.locator('#device-form-name').fill('Work phone');
  await page.locator('[data-testid="form-modal"] .btn-primary').click();
  await expect(page.locator('[data-testid="form-modal"]')).toHaveCount(0);

  expect(lastWrite(backend, 'PATCH')).toEqual({ method: 'PATCH', path: `/devices/${phone.device_id}`, body: { name: 'Work phone' } });
  await expect(page.getByRole('cell', { name: 'Work phone' })).toBeVisible();
});

test('the rename form refuses a blank name', async ({ page }) => {
  const backend = await mockBackend(page, { session: boss, devices: [phone] });
  await seedSession(page);

  await page.goto('/en/manage/devices');
  await waitForShellStyles(page);

  const menu = await openRowActions(page, page.getByRole('row').filter({ hasText: 'Pixel' }));
  await menu.getByRole('button', { name: 'Rename' }).click();
  await page.locator('#device-form-name').fill('   ');
  await page.locator('[data-testid="form-modal"] .btn-primary').click();

  await expect(page.getByText('Please enter a name')).toBeVisible();
  await expect(page.locator('[data-testid="form-modal"]')).toBeVisible();
  expect(backend.writes.filter((write) => write.method === 'PATCH')).toHaveLength(0);
});

test('deletes a device behind a confirmation', async ({ page }) => {
  const backend = await mockBackend(page, { session: boss, devices: [phone] });
  await seedSession(page);

  await page.goto('/en/manage/devices');
  await waitForShellStyles(page);

  const menu = await openRowActions(page, page.getByRole('row').filter({ hasText: 'Pixel' }));
  await menu.getByRole('button', { name: 'Delete' }).click();
  await expect(page.locator('[data-testid="form-modal"]')).toContainText('Delete Pixel?');
  await page.locator('[data-testid="form-modal"] .btn-error').click();

  await expect(page.locator('[data-testid="form-modal"]')).toHaveCount(0);
  expect(lastWrite(backend, 'DELETE')).toMatchObject({ method: 'DELETE', path: `/devices/${phone.device_id}` });
  await expect(page.getByText('No devices found.')).toBeVisible();
});
