import * as api from '@/api';
import { refreshSession } from '@/api-client/runtime';
import { useAlertStore } from '@/stores/alertStore';
import { useAuthStore } from '@/stores/authStore';
import { flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia, type Pinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { effectScope, nextTick, ref, type EffectScope } from 'vue';
import { SESSION_SOURCE } from '@/config/sessionSource';
import { useChatSocket } from './useChatSocket';

vi.mock('@/api', () => ({ getAgentDefaultsBySource: vi.fn(), getAgentsNames: vi.fn(), getProvidersModels: vi.fn(), getSessionsByUuid: vi.fn(), getSessionsByUuidMessages: vi.fn() }));

vi.mock('@/api-client/runtime', () => ({ refreshSession: vi.fn().mockResolvedValue(true) }));

const at = '2026-01-01T00:00:00Z';

function encoded(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function tokenExpiringIn(seconds: number): string {
  return `${encoded({ alg: 'HS256', typ: 'JWT' })}.${encoded({ sub: 'user-1', exp: Math.floor(Date.now() / 1000) + seconds })}.signature`;
}

const agedToken = () => tokenExpiringIn(-60);
const validToken = () => tokenExpiringIn(3600);

function envelope(payload: Record<string, unknown>) {
  return { agent_id: 'researcher:session-a', path: [], payload };
}

class FakeSocket {
  public static CONNECTING = 0;
  public static OPEN = 1;
  public static CLOSED = 3;
  public static opened: string[] = [];
  public static closed: string[] = [];
  public static instances: FakeSocket[] = [];

  public url: string;
  public sent: string[] = [];
  public readyState = FakeSocket.OPEN;
  public onopen: (() => void) | null = null;
  public onclose: ((event: { code: number }) => void) | null = null;
  public onerror: (() => void) | null = null;
  public onmessage: ((event: unknown) => void) | null = null;
  private listeners: Record<string, (() => void)[]> = {};

  public constructor(url: string) {
    this.url = url;
    FakeSocket.opened.push(url);
    FakeSocket.instances.push(this);
  }

  public addEventListener(type: string, listener: () => void) {
    (this.listeners[type] ??= []).push(listener);
  }

  public close() {
    FakeSocket.closed.push(this.url);
  }

  public open() {
    this.readyState = FakeSocket.OPEN;
    this.listeners.open?.forEach((listener) => listener());
    this.onopen?.();
  }

  public serverClose(code = 1006) {
    this.readyState = FakeSocket.CLOSED;
    this.onclose?.({ code });
  }

  public serverError() {
    this.onerror?.();
  }

  public send(data: string) {
    this.sent.push(data);
  }
}

function socketPath(url: string): string {
  return new URL(url).pathname;
}

let pinia: Pinia;
let scope: EffectScope;

function openChat(sessionId: ReturnType<typeof ref<string | undefined>>) {
  let chatSocket!: ReturnType<typeof useChatSocket>;
  scope = effectScope();
  scope.run(() => {
    chatSocket = useChatSocket(sessionId);
  });
  return chatSocket;
}

describe('useChatSocket', () => {
  beforeEach(() => {
    pinia = createPinia();
    setActivePinia(pinia);
    FakeSocket.opened = [];
    FakeSocket.closed = [];
    FakeSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeSocket);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => [] }));
    vi.clearAllMocks();
    (api.getAgentsNames as Mock).mockResolvedValue({ data: [{ id: 'agent-1', name: 'researcher' }] });
    (api.getAgentDefaultsBySource as Mock).mockResolvedValue({ error: { code: 'NOT_FOUND' } });
    (api.getProvidersModels as Mock).mockResolvedValue({ data: [{ name: 'openai', model_name: 'gpt-5' }] });
    (api.getSessionsByUuid as Mock).mockResolvedValue({ data: { id: 'session-a', plan_items: [] } });
    (api.getSessionsByUuidMessages as Mock).mockResolvedValue({ data: [] });
    (refreshSession as Mock).mockResolvedValue(true);
    useAuthStore().setTokens('access-token', 'refresh-token');
  });

  afterEach(() => {
    scope?.stop();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('opens the socket of the session it is given', async () => {
    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    expect(FakeSocket.opened.map(socketPath)).toEqual(['/agent-api/chat/ws/session-a']);
  });

  it('reads a listing of bare names, which is what an older data cloud answers with', async () => {
    (api.getAgentsNames as Mock).mockResolvedValue({ data: ['researcher', 'writer'] });

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    expect(chatSocket.agentNames).toEqual(['researcher', 'writer']);
    expect(chatSocket.defaultAgent).toBe('');
  });

  it('drops an agent the listing carries no name for', async () => {
    (api.getAgentsNames as Mock).mockResolvedValue({ data: [{ id: 'agent-1' }, { id: 'agent-2', name: 'writer' }] });

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    expect(chatSocket.agentNames).toEqual(['writer']);
  });

  it('resolves the stored default agent of this app source to its name', async () => {
    (api.getAgentsNames as Mock).mockResolvedValue({
      data: [
        { id: 'agent-1', name: 'researcher' },
        { id: 'agent-2', name: 'writer' },
      ],
    });
    (api.getAgentDefaultsBySource as Mock).mockResolvedValue({ data: { id: 'default-1', source: SESSION_SOURCE, agent_id: 'agent-2' } });

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    expect(api.getAgentDefaultsBySource).toHaveBeenCalledWith({ path: { source: SESSION_SOURCE } });
    expect(chatSocket.defaultAgent).toBe('writer');
  });

  it('holds no default when the source has none', async () => {
    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    expect(chatSocket.defaultAgent).toBe('');
  });

  it('holds no default when the stored agent is no longer listed', async () => {
    (api.getAgentDefaultsBySource as Mock).mockResolvedValue({ data: { id: 'default-1', source: SESSION_SOURCE, agent_id: 'agent-gone' } });

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    expect(chatSocket.defaultAgent).toBe('');
  });

  it('resolves the stored id of an agent whose name another agent shares', async () => {
    (api.getAgentsNames as Mock).mockResolvedValue({
      data: [
        { id: 'agent-1', name: 'researcher' },
        { id: 'agent-2', name: 'researcher' },
      ],
    });
    (api.getAgentDefaultsBySource as Mock).mockResolvedValue({ data: { id: 'default-1', source: SESSION_SOURCE, agent_id: 'agent-2' } });

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    expect(chatSocket.defaultAgent).toBe('researcher');
    expect(chatSocket.agentNames).toEqual(['researcher', 'researcher']);
  });

  it('reads the default again for every session it opens', async () => {
    const sessionId = ref('session-a');
    const chatSocket = openChat(sessionId);
    await chatSocket.load();
    expect(chatSocket.defaultAgent).toBe('');

    (api.getAgentDefaultsBySource as Mock).mockResolvedValue({ data: { id: 'default-2', source: SESSION_SOURCE, agent_id: 'agent-1' } });
    sessionId.value = 'session-b';
    await nextTick();
    await flushPromises();

    expect(chatSocket.defaultAgent).toBe('researcher');
  });

  it('reopens the socket when the session changes after load', async () => {
    const sessionId = ref('session-a');
    const chatSocket = openChat(sessionId);
    await chatSocket.load();

    sessionId.value = 'session-b';
    await nextTick();

    expect(FakeSocket.opened.map(socketPath)).toEqual(['/agent-api/chat/ws/session-a', '/agent-api/chat/ws/session-b']);
    expect(FakeSocket.closed.map(socketPath)).toEqual(['/agent-api/chat/ws/session-a']);
  });

  it('loads the session history it is given', async () => {
    (api.getSessionsByUuidMessages as Mock).mockResolvedValue({
      data: [{ seq: 1, role: 'user', data: { content: 'hi' } }],
    });

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    expect(api.getSessionsByUuidMessages).toHaveBeenCalledWith({ path: { uuid: 'session-a' } });
    expect(chatSocket.history).toEqual([{ seq: 1, role: 'user', data: { content: 'hi' } }]);
  });

  it('holds the loading flag until the session history has landed', async () => {
    let release: ((value: unknown) => void) | undefined;
    (api.getSessionsByUuidMessages as Mock).mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );

    const chatSocket = openChat(ref('session-a'));
    const loading = chatSocket.load();
    await flushPromises();

    expect(chatSocket.loading).toBe(true);

    release?.({ data: [{ seq: 1, role: 'user', data: { content: 'hi' } }] });
    await loading;

    expect(chatSocket.loading).toBe(false);
    expect(chatSocket.history).toHaveLength(1);
  });

  it('loads no history when there is no session', async () => {
    const chatSocket = openChat(ref(undefined));
    await chatSocket.load();

    expect(api.getSessionsByUuidMessages).not.toHaveBeenCalled();
    expect(chatSocket.history).toEqual([]);
    expect(chatSocket.planItems).toEqual([]);
  });

  it('rebuilds the turn a running chat has already streamed', async () => {
    (fetch as Mock).mockResolvedValue({
      ok: true,
      json: async () => [envelope({ role: 'user', content: [{ type: 'text', text: 'hi' }], created_at: at }), envelope({ type: 'content', content: 'Hel' }), envelope({ type: 'content', content: 'lo' })],
    });

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/chat/session-a/replay'), expect.anything());
    expect(chatSocket.history).toHaveLength(2);
    expect(chatSocket.history[1]).toMatchObject({ role: 'assistant', data: { content: 'Hello' } });
    expect(chatSocket.streaming).toBe(true);
  });

  it('leaves the history alone when no chat is running', async () => {
    (api.getSessionsByUuidMessages as Mock).mockResolvedValue({ data: [{ seq: 1, role: 'user', data: { content: 'hi' } }] });

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    expect(chatSocket.history).toEqual([{ seq: 1, role: 'user', data: { content: 'hi' } }]);
    expect(chatSocket.streaming).toBe(false);
  });

  it('catches up on the turn after a reconnect', async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    (fetch as Mock).mockResolvedValue({ ok: true, json: async () => [envelope({ type: 'content', content: 'Hello' })] });

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();
    (FakeSocket.instances[0] as FakeSocket).open();
    expect(fetch).toHaveBeenCalledTimes(1);

    (FakeSocket.instances[0] as FakeSocket).serverClose();
    vi.advanceTimersByTime(1000);
    await flushPromises();
    (FakeSocket.instances[1] as FakeSocket).open();
    await flushPromises();

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(chatSocket.history).toHaveLength(1);
    expect(chatSocket.streaming).toBe(true);
  });

  it('reports a session the cloud does not have', async () => {
    (api.getSessionsByUuid as Mock).mockResolvedValue({ error: { error: { code: 'NOT_FOUND', message: 'Session not found.' } } });
    (api.getSessionsByUuidMessages as Mock).mockResolvedValue({ error: { error: { code: 'NOT_FOUND', message: 'Session not found.' } } });

    const chatSocket = openChat(ref('session-gone'));
    await chatSocket.load();

    expect(chatSocket.missing).toBe(true);
    expect(chatSocket.history).toEqual([]);
  });

  it('does not ask for the replay of a session that does not exist', async () => {
    (api.getSessionsByUuid as Mock).mockResolvedValue({ error: { error: { code: 'NOT_FOUND', message: 'Session not found.' } } });
    (api.getSessionsByUuidMessages as Mock).mockResolvedValue({ error: { error: { code: 'NOT_FOUND', message: 'Session not found.' } } });

    const chatSocket = openChat(ref('session-gone'));
    await chatSocket.load();

    expect(fetch).not.toHaveBeenCalled();
  });

  it('reports a missing session when the socket is refused for it', async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();
    (FakeSocket.instances[0] as FakeSocket).serverClose(4403);
    vi.advanceTimersByTime(60000);

    expect(chatSocket.missing).toBe(true);
    expect(FakeSocket.opened).toHaveLength(1);
  });

  it('clears the missing flag when it opens another session', async () => {
    const sessionId = ref('session-gone');
    (api.getSessionsByUuid as Mock).mockResolvedValue({ error: { error: { code: 'NOT_FOUND', message: 'Session not found.' } } });
    (api.getSessionsByUuidMessages as Mock).mockResolvedValue({ error: { error: { code: 'NOT_FOUND', message: 'Session not found.' } } });
    const chatSocket = openChat(sessionId);
    await chatSocket.load();
    expect(chatSocket.missing).toBe(true);

    (api.getSessionsByUuid as Mock).mockResolvedValue({ data: { id: 'session-a', plan_items: [] } });
    (api.getSessionsByUuidMessages as Mock).mockResolvedValue({ data: [] });
    sessionId.value = 'session-a';
    await flushPromises();

    expect(chatSocket.missing).toBe(false);
  });

  it('loads the plan the session endpoint holds', async () => {
    (api.getSessionsByUuid as Mock).mockResolvedValue({ data: { id: 'session-a', plan_items: [{ id: 'p1', content: 'Draft the plan', status: 'completed' }] } });

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    expect(api.getSessionsByUuid).toHaveBeenCalledWith({ path: { uuid: 'session-a' } });
    expect(chatSocket.planItems).toEqual([{ id: 'p1', content: 'Draft the plan', status: 'completed' }]);
  });

  it('resolves the agent the session was talked to with to its name', async () => {
    (api.getSessionsByUuid as Mock).mockResolvedValue({ data: { id: 'session-a', plan_items: [], agent_id: 'agent-1' } });

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    expect(chatSocket.sessionAgentName).toBe('researcher');
  });

  it('holds no session agent when the session names one the listing lost', async () => {
    (api.getSessionsByUuid as Mock).mockResolvedValue({ data: { id: 'session-a', plan_items: [], agent_id: 'agent-gone' } });

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    expect(chatSocket.sessionAgentName).toBe('');
  });

  it('restores the provider the session was talked to with', async () => {
    (api.getSessionsByUuid as Mock).mockResolvedValue({ data: { id: 'session-a', plan_items: [], provider_name: 'anthropic' } });

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    expect(chatSocket.sessionProviderName).toBe('anthropic');
  });

  it('forgets the session agent when there is no session', async () => {
    const sessionId = ref<string | undefined>('session-a');
    (api.getSessionsByUuid as Mock).mockResolvedValue({ data: { id: 'session-a', plan_items: [], agent_id: 'agent-1' } });
    const chatSocket = openChat(sessionId);
    await chatSocket.load();

    sessionId.value = undefined;
    await flushPromises();

    expect(chatSocket.sessionAgentName).toBe('');
  });

  it('replaces the plan when the engine pushes a new one', async () => {
    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    const socket = FakeSocket.instances[0] as FakeSocket;
    socket.onmessage?.({ data: JSON.stringify({ agent_id: 'researcher:session-a', path: [], payload: [{ id: 'p1', content: 'Draft', status: 'pending' }] }) });

    expect(chatSocket.planItems).toEqual([{ id: 'p1', content: 'Draft', status: 'pending' }]);
  });

  it('clears the plan when the engine sends an empty one', async () => {
    (api.getSessionsByUuid as Mock).mockResolvedValue({ data: { id: 'session-a', plan_items: [{ id: 'p1', content: 'Draft', status: 'pending' }] } });
    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    const socket = FakeSocket.instances[0] as FakeSocket;
    socket.onmessage?.({ data: JSON.stringify({ agent_id: 'researcher:session-a', path: [], payload: [] }) });

    expect(chatSocket.planItems).toEqual([]);
  });

  it('sends the turn the agent cloud resolves', async () => {
    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    chatSocket.send('hello', 'researcher', 'openai');

    expect(FakeSocket.instances[0]?.sent).toEqual([JSON.stringify({ content: 'hello', provider: 'openai', agent: 'researcher' })]);
  });

  it('holds a turn until the socket opens', async () => {
    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    const socket = FakeSocket.instances[0] as FakeSocket;
    socket.readyState = FakeSocket.CONNECTING;
    chatSocket.send('hello', 'researcher', 'openai');

    expect(socket.sent).toEqual([]);

    socket.open();

    expect(socket.sent).toEqual([JSON.stringify({ content: 'hello', provider: 'openai', agent: 'researcher' })]);
  });

  it('sends a stop for the turn in flight', async () => {
    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    chatSocket.send('hello', 'researcher', 'openai');
    chatSocket.stop();

    expect(FakeSocket.instances[0]?.sent).toEqual([JSON.stringify({ content: 'hello', provider: 'openai', agent: 'researcher' }), JSON.stringify({ kind: 'stop' })]);
  });

  it('reads the stored turn back after a stop', async () => {
    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();
    chatSocket.send('hello', 'researcher', 'openai');

    const socket = FakeSocket.instances[0] as FakeSocket;
    socket.onmessage?.({ data: JSON.stringify({ agent_id: '', path: [], payload: { type: 'content', content: 'hel' } }) });
    expect(chatSocket.history).toHaveLength(1);

    (api.getSessionsByUuidMessages as Mock).mockResolvedValue({
      data: [
        { seq: 0, role: 'user', data: { role: 'user', content: [{ type: 'text', text: 'hello' }], created_at: at, id: 'm1' }, created_at: at },
        { seq: 1, role: 'assistant', data: { role: 'assistant', content: 'hel', created_at: at, id: 'a1' }, created_at: at },
      ],
    });
    socket.onmessage?.({ data: JSON.stringify({ agent_id: '', path: [], payload: { type: 'error', content: 'chat stopped' } }) });
    await flushPromises();

    expect(chatSocket.history.map((entry) => entry.role)).toEqual(['user', 'assistant']);
    expect(chatSocket.history[1]).toMatchObject({ data: { content: 'hel', id: 'a1' } });
    expect(chatSocket.streaming).toBe(false);
  });

  it('does not mark a replay that ended in an error as streaming', async () => {
    (fetch as Mock).mockResolvedValue({
      ok: true,
      json: async () => [envelope({ type: 'content', content: 'Hel' }), envelope({ type: 'error', content: 'chat stopped' })],
    });

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    expect(chatSocket.history[0]).toMatchObject({ role: 'assistant', data: { content: 'Hel' } });
    expect(chatSocket.streaming).toBe(false);
  });

  it('tracks a turn in flight until the assistant lands', async () => {
    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    chatSocket.send('hello', 'researcher', 'openai');
    expect(chatSocket.streaming).toBe(true);

    const socket = FakeSocket.instances[0] as FakeSocket;
    socket.onmessage?.({ data: JSON.stringify({ agent_id: 'researcher:session-a', path: [], payload: { role: 'assistant', content: 'hi', created_at: '2026-01-01T00:00:00Z' } }) });

    expect(chatSocket.streaming).toBe(false);
  });

  it('names no turn until the sent one is echoed back', async () => {
    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    chatSocket.send('hello', 'researcher', 'openai');

    expect(chatSocket.streamingFromSeq).toBeNull();
  });

  it('names the turn it is writing once that turn reaches the history', async () => {
    (api.getSessionsByUuidMessages as Mock).mockResolvedValue({ data: [{ seq: 1, role: 'user', data: { content: 'earlier' } }] });

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();
    chatSocket.send('hello', 'researcher', 'openai');

    const socket = FakeSocket.instances[0] as FakeSocket;
    socket.onmessage?.({ data: JSON.stringify({ agent_id: 'researcher:session-a', path: [], payload: { role: 'user', content: [{ type: 'text', text: 'hello' }], created_at: '2026-01-01T00:00:00Z' } }) });

    expect(chatSocket.streamingFromSeq).toBe(chatSocket.history[1].seq);
  });

  it('forgets the turn it wrote once the assistant lands', async () => {
    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();
    chatSocket.send('hello', 'researcher', 'openai');

    const socket = FakeSocket.instances[0] as FakeSocket;
    socket.onmessage?.({ data: JSON.stringify({ agent_id: 'researcher:session-a', path: [], payload: { role: 'user', content: [{ type: 'text', text: 'hello' }], created_at: '2026-01-01T00:00:00Z' } }) });
    socket.onmessage?.({ data: JSON.stringify({ agent_id: 'researcher:session-a', path: [], payload: { role: 'assistant', content: 'hi', created_at: '2026-01-01T00:00:00Z' } }) });

    expect(chatSocket.streamingFromSeq).toBeUndefined();
  });

  it('names no turn for a replay, which is rebuilt whole', async () => {
    (fetch as Mock).mockResolvedValue({
      ok: true,
      json: async () => [envelope({ role: 'user', content: [{ type: 'text', text: 'hi' }], created_at: at }), envelope({ type: 'content', content: 'Hel' })],
    });

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    expect(chatSocket.streaming).toBe(true);
    expect(chatSocket.streamingFromSeq).toBeUndefined();
  });

  it('ends the turn in flight when an error lands', async () => {
    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    chatSocket.send('hello', 'researcher', 'openai');

    const socket = FakeSocket.instances[0] as FakeSocket;
    socket.onmessage?.({ data: JSON.stringify({ agent_id: '', path: [], payload: { type: 'error', content: 'provider exploded' } }) });

    expect(chatSocket.streaming).toBe(false);
  });

  it('raises an alert for a real error', async () => {
    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();
    const alertStore = useAlertStore();
    const alert = vi.spyOn(alertStore, 'addItem');

    const socket = FakeSocket.instances[0] as FakeSocket;
    socket.onmessage?.({ data: JSON.stringify({ agent_id: '', path: [], payload: { type: 'error', content: 'provider exploded' } }) });

    expect(alert).toHaveBeenCalledWith({ level: 'error', message: 'provider exploded' });
  });

  it('stays quiet about a stopped turn', async () => {
    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();
    const alertStore = useAlertStore();
    const alert = vi.spyOn(alertStore, 'addItem');

    chatSocket.send('hello', 'researcher', 'openai');

    const socket = FakeSocket.instances[0] as FakeSocket;
    socket.onmessage?.({ data: JSON.stringify({ agent_id: '', path: [], payload: { type: 'error', content: 'chat stopped' } }) });

    expect(alert).not.toHaveBeenCalled();
    expect(chatSocket.streaming).toBe(false);
  });

  it('reopens the socket and sends a turn typed while it was closed', async () => {
    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    const first = FakeSocket.instances[0] as FakeSocket;
    first.readyState = FakeSocket.CLOSED;
    chatSocket.send('hello', 'researcher', 'openai');
    await flushPromises();

    expect(first.sent).toEqual([]);
    expect(FakeSocket.instances).toHaveLength(2);

    const second = FakeSocket.instances[1] as FakeSocket;
    second.open();

    expect(second.sent).toEqual([JSON.stringify({ content: 'hello', provider: 'openai', agent: 'researcher' })]);
  });

  it('reports a turn as sent only once it reaches the socket', async () => {
    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();
    const onSent = vi.fn();

    const socket = FakeSocket.instances[0] as FakeSocket;
    socket.readyState = FakeSocket.CONNECTING;
    chatSocket.send('hello', 'researcher', 'openai', onSent);

    expect(onSent).not.toHaveBeenCalled();

    socket.open();

    expect(onSent).toHaveBeenCalledTimes(1);
  });

  it('cancels a turn that never reached the socket', async () => {
    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();
    const onSent = vi.fn();

    const socket = FakeSocket.instances[0] as FakeSocket;
    socket.readyState = FakeSocket.CONNECTING;
    chatSocket.send('hello', 'researcher', 'openai', onSent);
    chatSocket.stop();

    socket.open();

    expect(socket.sent).toEqual([]);
    expect(onSent).not.toHaveBeenCalled();
    expect(chatSocket.streaming).toBe(false);
  });

  it('renews the token before reopening the socket for a queued turn', async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    const first = FakeSocket.instances[0] as FakeSocket;
    first.readyState = FakeSocket.CLOSED;
    useAuthStore().setTokens(agedToken(), 'refresh-token');
    chatSocket.send('hello', 'researcher', 'openai');
    await flushPromises();

    (FakeSocket.instances[1] as FakeSocket).serverClose();
    vi.advanceTimersByTime(1000);
    await flushPromises();

    expect(refreshSession).toHaveBeenCalled();
    expect(FakeSocket.instances).toHaveLength(3);
  });

  it('renews an aged token before the first connection', async () => {
    useAuthStore().setTokens(agedToken(), 'refresh-token');

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(FakeSocket.instances).toHaveLength(1);
  });

  it('reuses a token that is still valid', async () => {
    useAuthStore().setTokens(validToken(), 'refresh-token');

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    expect(refreshSession).not.toHaveBeenCalled();
  });

  it('refreshes the token and pushes it to the open socket before it expires', async () => {
    vi.useFakeTimers();
    useAuthStore().setTokens(tokenExpiringIn(120), 'refresh-token');

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();
    const socket = FakeSocket.instances[0] as FakeSocket;
    socket.open();
    (refreshSession as Mock).mockClear();

    await vi.advanceTimersByTimeAsync(60000);

    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(socket.sent).toEqual([JSON.stringify({ kind: 'token', token: useAuthStore().accessToken })]);
  });

  it('renews and pushes the token when the server asks for one, even though this clock says it is valid', async () => {
    useAuthStore().setTokens(validToken(), 'refresh-token');

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();
    const socket = FakeSocket.instances[0] as FakeSocket;
    socket.open();
    (refreshSession as Mock).mockClear();

    socket.onmessage?.({ data: JSON.stringify(envelope({ type: 'token_required', content: '' })) });
    await flushPromises();

    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(socket.sent).toEqual([JSON.stringify({ kind: 'token', token: useAuthStore().accessToken })]);
  });

  it('says the session is over when the token it asked for cannot be rotated', async () => {
    useAuthStore().setTokens(validToken(), 'refresh-token');

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();
    const socket = FakeSocket.instances[0] as FakeSocket;
    socket.open();
    const alertStore = useAlertStore();
    const alert = vi.spyOn(alertStore, 'addItem');
    (refreshSession as Mock).mockResolvedValue(false);

    socket.onmessage?.({ data: JSON.stringify(envelope({ type: 'token_required', content: '' })) });
    await flushPromises();

    expect(alert).toHaveBeenCalledWith({ level: 'error', message: expect.stringContaining('sign in again') });
    expect(socket.sent).toEqual([]);
  });

  it('does not reopen a socket on a token it could not rotate', async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();
    (refreshSession as Mock).mockResolvedValue(false);

    (FakeSocket.instances[0] as FakeSocket).serverClose(4401);
    vi.advanceTimersByTime(1000);
    await flushPromises();

    expect(FakeSocket.opened).toHaveLength(1);
    expect(chatSocket.status).toBe('error');
    expect(chatSocket.streaming).toBe(false);
  });

  it('keeps the token request out of the conversation', async () => {
    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();
    const socket = FakeSocket.instances[0] as FakeSocket;
    socket.open();

    socket.onmessage?.({ data: JSON.stringify(envelope({ type: 'token_required', content: '' })) });
    await flushPromises();

    expect(chatSocket.history).toEqual([]);
    expect(chatSocket.streaming).toBe(false);
  });

  it('pushes a pair another tab rotated without waiting for its own timer', async () => {
    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();
    const socket = FakeSocket.instances[0] as FakeSocket;
    socket.open();

    useAuthStore().adoptTokens({ accessToken: 'other-tab-access', refreshToken: 'other-tab-refresh' });
    await nextTick();

    expect(socket.sent).toEqual([JSON.stringify({ kind: 'token', token: 'other-tab-access' })]);
  });

  it('renews the token when the socket rejects it', async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();
    (refreshSession as Mock).mockClear();

    (FakeSocket.instances[0] as FakeSocket).serverClose(4401);
    vi.advanceTimersByTime(1000);
    await flushPromises();

    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(FakeSocket.opened).toHaveLength(2);
  });

  it('renews the token and replaces the socket before sending over an aged one', async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();
    (FakeSocket.instances[0] as FakeSocket).open();
    (refreshSession as Mock).mockClear();

    useAuthStore().setTokens(agedToken(), 'refresh-token');
    chatSocket.send('hello', 'researcher', 'openai');
    await flushPromises();

    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(FakeSocket.closed.map(socketPath)).toEqual(['/agent-api/chat/ws/session-a']);
    expect(FakeSocket.instances).toHaveLength(2);
    expect(chatSocket.streaming).toBe(true);

    const replacement = FakeSocket.instances[1] as FakeSocket;
    replacement.open();

    expect(replacement.sent).toEqual([JSON.stringify({ content: 'hello', provider: 'openai', agent: 'researcher' })]);
  });

  it('does not deliver a queued turn to another session', async () => {
    const sessionId = ref('session-a');
    const chatSocket = openChat(sessionId);
    await chatSocket.load();

    const first = FakeSocket.instances[0] as FakeSocket;
    first.readyState = FakeSocket.CONNECTING;
    chatSocket.send('hello', 'researcher', 'openai');

    sessionId.value = 'session-b';
    await nextTick();

    const second = FakeSocket.instances.at(-1) as FakeSocket;
    second.open();

    expect(first.sent).toEqual([]);
    expect(second.sent).toEqual([]);
  });

  it('stops sending to the session it left', async () => {
    const sessionId = ref('session-a');
    const chatSocket = openChat(sessionId);
    await chatSocket.load();

    sessionId.value = 'session-b';
    await nextTick();
    chatSocket.send('hello', 'researcher', 'openai');

    expect(FakeSocket.instances[0]?.sent).toEqual([]);
    expect(FakeSocket.instances[1]?.sent).toHaveLength(1);
  });

  it('reports no connection when there is no session', async () => {
    const chatSocket = openChat(ref(undefined));
    await chatSocket.load();

    expect(chatSocket.status).toBe('idle');
  });

  it('reports the connection while it opens and once it is up', async () => {
    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    expect(chatSocket.status).toBe('connecting');

    (FakeSocket.instances[0] as FakeSocket).open();

    expect(chatSocket.status).toBe('connected');
  });

  it('reports an error and reconnects after the socket closes', async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    (FakeSocket.instances[0] as FakeSocket).serverClose();

    expect(chatSocket.status).toBe('error');
    expect(FakeSocket.opened).toHaveLength(1);

    vi.advanceTimersByTime(1000);
    await flushPromises();

    expect(FakeSocket.opened.map(socketPath)).toEqual(['/agent-api/chat/ws/session-a', '/agent-api/chat/ws/session-a']);
    expect(chatSocket.status).toBe('connecting');
  });

  it('waits longer after every failed attempt, up to the ceiling', async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    const closeLatest = () => (FakeSocket.instances.at(-1) as FakeSocket).serverClose();
    const advance = async (ms: number) => {
      vi.advanceTimersByTime(ms);
      await flushPromises();
    };

    closeLatest();
    await advance(999);
    expect(FakeSocket.opened).toHaveLength(1);
    await advance(1);
    expect(FakeSocket.opened).toHaveLength(2);

    closeLatest();
    await advance(1999);
    expect(FakeSocket.opened).toHaveLength(2);
    await advance(1);
    expect(FakeSocket.opened).toHaveLength(3);

    closeLatest();
    await advance(3999);
    expect(FakeSocket.opened).toHaveLength(3);
    await advance(1);
    expect(FakeSocket.opened).toHaveLength(4);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      closeLatest();
      await advance(4999);
      expect(FakeSocket.opened).toHaveLength(4 + attempt);
      await advance(1);
      expect(FakeSocket.opened).toHaveLength(5 + attempt);
    }
  });

  it('keeps retrying an unreachable session without giving up', async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    for (let attempt = 0; attempt < 25; attempt += 1) {
      (FakeSocket.instances.at(-1) as FakeSocket).serverClose();
      vi.advanceTimersByTime(5000);
      await flushPromises();
    }

    expect(FakeSocket.opened).toHaveLength(26);
  });

  it('does not reconnect the socket of the session it left', async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    const sessionId = ref('session-a');
    const chatSocket = openChat(sessionId);
    await chatSocket.load();

    sessionId.value = 'session-b';
    await nextTick();

    (FakeSocket.instances[0] as FakeSocket).serverClose();
    vi.advanceTimersByTime(60000);

    expect(FakeSocket.opened).toHaveLength(2);
  });

  it('stops retrying once the scope is disposed', async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();

    (FakeSocket.instances[0] as FakeSocket).serverClose();
    scope.stop();
    vi.advanceTimersByTime(60000);

    expect(FakeSocket.opened).toHaveLength(1);
  });

  it('reverts a message through the agent cloud and resyncs the history', async () => {
    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();
    const kept = { seq: 0, role: 'user', data: { content: 'kept', created_at: at } };
    (api.getSessionsByUuidMessages as Mock).mockResolvedValue({ data: [kept] });

    const result = await chatSocket.revert('m2');

    expect(result).toBe(true);
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/chat/session-a/revert'), expect.objectContaining({ method: 'POST' }));
    expect(chatSocket.history).toEqual([kept]);
  });

  it('alerts and keeps the history when the revert is rejected', async () => {
    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();
    const alert = vi.spyOn(useAlertStore(), 'addItem');
    (fetch as Mock).mockResolvedValue({ ok: false, json: async () => ({}) });

    const result = await chatSocket.revert('m2');

    expect(result).toBe(false);
    expect(alert).toHaveBeenCalledTimes(1);
  });

  it('folds a frame replayed over the live stream in once', async () => {
    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();
    chatSocket.send('hello', 'researcher', 'openai');

    const socket = FakeSocket.instances[0] as FakeSocket;
    const chunk = JSON.stringify({ agent_id: 'researcher:session-a', path: [], seq: 7, payload: { type: 'content', content: 'hi' } });
    socket.onmessage?.({ data: chunk });

    socket.onmessage?.({ data: chunk });

    expect(chatSocket.history).toHaveLength(1);
    expect(chatSocket.history[0]).toMatchObject({ role: 'assistant', data: { content: 'hi' } });
  });

  it('starts a fresh entry for the turn after a stop', async () => {
    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();
    chatSocket.send('hello', 'researcher', 'openai');

    const socket = FakeSocket.instances[0] as FakeSocket;
    socket.onmessage?.({ data: JSON.stringify({ agent_id: 'researcher:session-a', path: [], seq: 1, payload: { type: 'content', content: 'stopped text' } }) });

    (api.getSessionsByUuidMessages as Mock).mockResolvedValue({ error: { code: 'UNAVAILABLE' } });
    socket.onmessage?.({ data: JSON.stringify({ agent_id: '', path: [], payload: { type: 'error', content: 'chat stopped' } }) });
    await flushPromises();

    chatSocket.send('again', 'researcher', 'openai');
    socket.onmessage?.({ data: JSON.stringify({ agent_id: 'researcher:session-a', path: [], seq: 2, payload: { type: 'content', content: 'fresh answer' } }) });

    const answers = chatSocket.history.filter((entry) => entry.role === 'assistant');

    expect(answers.map((entry) => entry.data.content)).toEqual(['stopped text', 'fresh answer']);
  });

  it('runs one resync when two are asked for at once', async () => {
    const chatSocket = openChat(ref('session-a'));
    await chatSocket.load();
    (fetch as Mock).mockClear();

    await Promise.all([chatSocket.resync(), chatSocket.resync()]);

    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
