import { expect, test, type Page } from '@playwright/test';
import { boss, mockBackend, seedSession, type MockAgent, type MockProvider, type MockSession, type MockSessionMessage } from './support/mock-backend';

const session: MockSession = {
  id: 'eeeeeeee-3333-4333-8333-eeeeeeeeeeee',
  title: 'Code answer',
  created_at: '2026-04-05T06:07:08Z',
  updated_at: '2026-04-08T09:10:11Z',
};

const agent: MockAgent = { id: 'agent-1', name: 'researcher', description: '', created_at: '2026-01-01T00:00:00Z' };

const provider: MockProvider = { id: 'provider-1', name: 'openai', model_name: 'gpt-5', created_at: '2026-01-01T00:00:00Z' };

const ANSWER = ['Here is the answer:', '', '```js', 'const answer = 42;', '// a comment', '```', '', '```python', 'def greet(name):', '    return name', '```', ''].join('\n');

const at = '2026-05-06T07:08:09Z';

function messages(): MockSessionMessage[] {
  return [
    { seq: 0, role: 'user', data: { id: 'u1', role: 'user', content: [{ type: 'text', text: 'show me code' }], created_at: at }, created_at: at },
    { seq: 1, role: 'assistant', data: { role: 'assistant', content: ANSWER, created_at: at }, created_at: at },
  ];
}

async function openChat(page: Page) {
  await mockBackend(page, { session: boss, sessions: [{ ...session, messages: messages() }], agents: [agent], providers: [provider] });
  await seedSession(page);
  await page.goto(`/en/chat/${session.id}`);
  await expect(page.getByTestId('chat-page')).toBeAttached();
  const answer = page.getByTestId('turn-answer');
  await expect(answer).toContainText('const answer = 42;');
  return answer;
}

interface HighlightState {
  keys: string[];
  sizes: Record<string, number>;
  ranges: number;
}

function highlightState(page: Page): Promise<HighlightState> {
  return page.evaluate(() => {
    const registry = (globalThis as unknown as { CSS?: { highlights?: Map<string, Set<Range>> } }).CSS?.highlights;
    if (!registry) {
      return { keys: [], sizes: {}, ranges: 0 };
    }
    const sizes = Object.fromEntries([...registry].map(([name, ranges]) => [name, ranges.size]));
    const ranges = Object.values(sizes).reduce((sum, size) => sum + size, 0);
    return { keys: [...registry.keys()].sort(), sizes, ranges };
  });
}

test('colours the tokens of a fenced code block without touching the markup', async ({ page }) => {
  const answer = await openChat(page);

  await expect.poll(async () => (await highlightState(page)).ranges).toBeGreaterThan(0);

  const state = await highlightState(page);
  expect(state.keys).toEqual(expect.arrayContaining(['comment', 'numeric', 'storage', 'variable']));

  await expect(answer.locator('pre code span')).toHaveCount(0);
  await expect(answer.locator('pre code').first()).toHaveText('const answer = 42;\n// a comment');

  const surface = await page.evaluate(() => {
    const pre = document.querySelector('[data-testid="turn-answer"] pre') as HTMLElement;
    const root = getComputedStyle(document.documentElement);
    return {
      background: getComputedStyle(pre).backgroundColor,
      surface: getComputedStyle(document.body).getPropertyValue('--color-base-300').trim(),
      keyword: root.getPropertyValue('--syntax-keyword').trim(),
      secondary: root.getPropertyValue('--color-secondary').trim(),
    };
  });
  expect(surface.background).not.toBe('rgba(0, 0, 0, 0)');
  expect(surface.keyword).toContain('color-mix');
});

test('colours the block once it streams in, not only when the page loads', async ({ page }) => {
  const socket: { send: (payload: string) => void } = { send: () => undefined };
  await mockBackend(page, { session: boss, sessions: [session], agents: [agent], providers: [provider] });
  await seedSession(page);
  await page.routeWebSocket(/\/agent-api\/chat\/ws\//, (ws) => {
    socket.send = (payload) => ws.send(payload);
  });
  await page.goto(`/en/chat/${session.id}`);
  await expect(page.getByTestId('chat-page')).toBeAttached();
  await expect(page.getByTestId('chat-input')).toBeEnabled();

  await page.getByTestId('chat-input').fill('show me code');
  await page.getByTestId('chat-send').click();

  const frame = (content: string) => JSON.stringify({ agent_id: 'researcher:session', path: [], payload: { role: 'assistant', content, created_at: at } });
  socket.send(frame(['```js', 'const answer = 42;', '```'].join('\n')));

  const answer = page.getByTestId('turn-answer');
  await expect(answer).toContainText('const answer = 42;');
  await expect.poll(async () => (await highlightState(page)).ranges).toBeGreaterThan(0);
  await expect(answer.locator('pre code span')).toHaveCount(0);
});

test('follows the theme family the console is set to', async ({ page }) => {
  await openChat(page);

  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.syntaxTheme)).toBe('base');

  await page.locator('#theme-switcher').click();
  await page.getByRole('button', { name: 'Red Queen' }).click();

  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.syntaxTheme)).toBe('redqueen');
  await expect(page.evaluate(() => document.documentElement.dataset.theme)).resolves.toContain('redqueen');
  await expect.poll(async () => (await highlightState(page)).ranges).toBeGreaterThan(0);
});
