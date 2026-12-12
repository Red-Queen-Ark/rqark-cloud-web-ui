import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { boss, mockBackend, plain, seedSession, type MockSkill, type MockUser } from '../support/mock-backend';
import { openRowActions } from '../support/row-actions';

const skills: MockSkill[] = [
  { name: 'pdf-forms', description: 'Fill and flatten AcroForm PDFs.', version: '1.0.0', size_bytes: 4096, created_at: '2026-04-01T00:00:00Z', updated_at: '2026-04-02T00:00:00Z' },
  { name: 'weekly-report', description: 'Write the weekly report from the task board.', version: '2.1.0', size_bytes: 2048, created_at: '2026-04-03T00:00:00Z', updated_at: '2026-04-04T00:00:00Z' },
];

async function openSkills(page: Page, seeded: MockSkill[] = skills, session: MockUser = boss, installed: { name: string; description: string; dir: string }[] = []) {
  const backend = await mockBackend(page, { session, skills: seeded });
  await page.route(
    (url) => url.pathname === '/agent-api/workspace/skills',
    (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ skills: installed }) }),
  );
  await seedSession(page);
  await page.goto('/en/manage/skills');
  return backend;
}

test('the skills page shows each skill as a card', async ({ page }) => {
  await openSkills(page);

  await expect(page.getByTestId('skills-grid')).toBeVisible();
  await expect(page.getByTestId('skill-row-pdf-forms')).toBeVisible();
  await expect(page.getByTestId('skill-row-weekly-report')).toBeVisible();
  await expect(page.getByTestId('skill-name-pdf-forms')).toHaveText('pdf-forms');
  await expect(page.getByTestId('skill-row-pdf-forms')).toContainText('v1.0.0');
  await expect(page.getByTestId('skill-row-pdf-forms')).toContainText('Fill and flatten AcroForm PDFs.');
});

test('installing a skill asks the agent cloud and marks the card', async ({ page }) => {
  await openSkills(page);
  await page.route(
    (url) => url.pathname === '/agent-api/workspace/skills/install',
    (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ name: 'pdf-forms', description: 'pdf', dir: '/workspace/.rqark/skills/pdf-forms' }) }),
  );

  await page.getByTestId('skill-install-pdf-forms').click();

  await expect(page.getByTestId('skill-row-pdf-forms').getByTestId('skill-installed-pdf-forms')).toBeVisible();
  await expect(page.getByTestId('skill-install-pdf-forms')).toHaveCount(0);
});

test('a skill already in the sandbox opens as installed', async ({ page }) => {
  const backend = await openSkills(page, skills, boss, [{ name: 'pdf-forms', description: 'pdf', dir: '/workspace/.rqark/skills/pdf-forms' }]);

  await expect(page.getByTestId('skill-row-pdf-forms').getByTestId('skill-installed-pdf-forms')).toBeVisible();
  await expect(page.getByTestId('skill-install-weekly-report')).toBeVisible();
  expect(backend.requests).toContain('GET /skills');
});

test('uninstalling a skill asks the agent cloud and offers install again', async ({ page }) => {
  await openSkills(page, skills, boss, [{ name: 'pdf-forms', description: 'pdf', dir: '/workspace/.rqark/skills/pdf-forms' }]);
  let removed = '';
  await page.route(
    (url) => url.pathname === '/agent-api/workspace/skills/pdf-forms',
    (route) => {
      removed = route.request().method();
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ name: 'pdf-forms', path: '.rqark/skills/pdf-forms', deleted: true }) });
    },
  );

  await page.getByTestId('skill-uninstall-pdf-forms').click();

  await expect(page.getByTestId('skill-install-pdf-forms')).toBeVisible();
  await expect(page.getByTestId('skill-installed-pdf-forms')).toHaveCount(0);
  expect(removed).toBe('DELETE');
});

test('downloading a skill saves the original archive', async ({ page }) => {
  const backend = await openSkills(page);

  const downloadPromise = page.waitForEvent('download');
  const menu = await openRowActions(page, page.getByTestId('skill-row-pdf-forms'));
  await menu.getByTestId('skill-download-pdf-forms').click();

  expect((await downloadPromise).suggestedFilename()).toBe('pdf-forms.zip');
  expect(backend.requests).toContain('GET /skills/pdf-forms/download');
});

test('deleting a skill removes its card', async ({ page }) => {
  const backend = await openSkills(page);

  const menu = await openRowActions(page, page.getByTestId('skill-row-weekly-report'));
  await menu.getByTestId('skill-delete-weekly-report').click();
  await page.getByRole('button', { name: 'Delete' }).last().click();

  await expect(page.getByTestId('skill-row-weekly-report')).toHaveCount(0);
  await expect(page.getByTestId('skill-row-pdf-forms')).toBeVisible();
  expect(backend.writes.filter((write) => write.method === 'DELETE' && write.path === '/skills/weekly-report')).toHaveLength(1);
});

test('the empty page offers the upload instead of a dead end', async ({ page }) => {
  await openSkills(page, []);

  await expect(page.getByTestId('skill-row-pdf-forms')).toHaveCount(0);
  await expect(page.locator('#skills-empty-upload')).toBeVisible();
  await expect(page.locator('#skills-empty-upload')).toHaveText('Upload');
});

test('a plain account cannot upload or delete', async ({ page }) => {
  await openSkills(page, skills, plain);

  await expect(page.getByTestId('skills-upload')).toHaveCount(0);
  await expect(page.getByTestId('skill-delete-pdf-forms')).toHaveCount(0);
  await expect(page.getByTestId('skill-install-pdf-forms')).toBeVisible();
});
