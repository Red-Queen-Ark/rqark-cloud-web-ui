import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick, ref, type EffectScope } from 'vue';
import { useWebSocket } from './useWebSocket';

class FakeSocket {
  public static CONNECTING = 0;
  public static OPEN = 1;
  public static CLOSING = 2;
  public static CLOSED = 3;
  public static opened: string[] = [];
  public static closed: string[] = [];
  public static instances: FakeSocket[] = [];

  public url: string;
  public sent: string[] = [];
  public readyState = FakeSocket.CONNECTING;
  public onopen: (() => void) | null = null;
  public onclose: ((event: { code: number }) => void) | null = null;
  public onerror: ((event: Event) => void) | null = null;
  public onmessage: ((event: { data: unknown }) => void) | null = null;

  public constructor(url: string) {
    this.url = url;
    FakeSocket.opened.push(url);
    FakeSocket.instances.push(this);
  }

  public close() {
    FakeSocket.closed.push(this.url);
    this.readyState = FakeSocket.CLOSED;
  }

  public open() {
    this.readyState = FakeSocket.OPEN;
    this.onopen?.();
  }

  public serverClose(code = 1006) {
    this.readyState = FakeSocket.CLOSED;
    this.onclose?.({ code });
  }

  public serverError() {
    this.onerror?.({} as Event);
  }

  public send(data: string) {
    this.sent.push(data);
  }
}

let scope: EffectScope;

function open(options: Parameters<typeof useWebSocket>[1] = {}, url: Parameters<typeof useWebSocket>[0] = 'ws://example.test/room') {
  let socket!: ReturnType<typeof useWebSocket>;
  scope = effectScope();
  scope.run(() => {
    socket = useWebSocket(url, options);
  });
  return socket;
}

function latest() {
  return FakeSocket.instances.at(-1) as FakeSocket;
}

beforeEach(() => {
  FakeSocket.opened = [];
  FakeSocket.closed = [];
  FakeSocket.instances = [];
  vi.stubGlobal('WebSocket', FakeSocket);
});

afterEach(() => {
  scope?.stop();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('useWebSocket', () => {
  it('stays idle without a url', async () => {
    const socket = open({}, '');

    await socket.connect();

    expect(FakeSocket.opened).toEqual([]);
    expect(socket.status.value).toBe('idle');
  });

  it('opens the url it is given and reports the connection', async () => {
    const socket = open();

    const opening = socket.connect();
    expect(socket.status.value).toBe('connecting');
    await opening;

    expect(FakeSocket.opened).toEqual(['ws://example.test/room']);

    latest().open();

    expect(socket.status.value).toBe('connected');
    expect(socket.connected.value).toBe(true);
  });

  it('refuses to send before the socket is open', async () => {
    const socket = open();
    expect(socket.send('x')).toBe(false);

    const opening = socket.connect();
    await opening;

    latest().open();

    expect(socket.send('x')).toBe(true);
    expect(latest().sent).toEqual(['x']);
  });

  it('leaves an open socket alone when asked to connect again', async () => {
    const socket = open();
    await socket.connect();
    latest().open();

    await socket.connect();

    expect(FakeSocket.opened).toHaveLength(1);
  });

  it('delivers a message to the option callback and every subscription', async () => {
    const onMessage = vi.fn();
    const socket = open({ onMessage });
    await socket.connect();
    latest().open();

    const first = vi.fn();
    const second = vi.fn();
    const off = socket.onmessage(first);
    socket.onmessage(second);

    latest().onmessage?.({ data: '{"a":1}' });

    expect(onMessage).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(socket.lastMessage.value).toBe('{"a":1}');

    off();
    latest().onmessage?.({ data: '{"a":2}' });

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(2);
  });

  it('runs the open and close hooks', async () => {
    const onOpen = vi.fn();
    const onClose = vi.fn();
    const socket = open({ onOpen, onClose, reconnect: false });
    await socket.connect();

    latest().open();
    expect(onOpen).toHaveBeenCalledTimes(1);

    latest().serverClose(1000);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledWith({ code: 1000 });
    expect(socket.status.value).toBe('disconnected');
    expect(socket.connected.value).toBe(false);
  });

  it('reports an error and keeps the socket registered', async () => {
    const onError = vi.fn();
    const socket = open({ onError, reconnect: false });
    await socket.connect();
    latest().open();

    latest().serverError();

    expect(onError).toHaveBeenCalledTimes(1);
    expect(socket.status.value).toBe('error');
    expect(socket.lastError.value).toEqual({});
  });

  it('reconnects after the delay it is given', async () => {
    vi.useFakeTimers();
    const socket = open({ reconnectDelay: 1000 });
    await socket.connect();
    latest().open();

    latest().serverClose();

    vi.advanceTimersByTime(999);
    expect(FakeSocket.opened).toHaveLength(1);

    vi.advanceTimersByTime(1);
    await flushPromises();
    expect(FakeSocket.opened).toHaveLength(2);
  });

  it('doubles the delay up to the ceiling', async () => {
    vi.useFakeTimers();
    const socket = open({ reconnectDelay: 1000, maxReconnectDelay: 3000 });
    await socket.connect();

    const advance = async (ms: number) => {
      vi.advanceTimersByTime(ms);
      await flushPromises();
    };

    latest().serverClose();
    await advance(999);
    expect(FakeSocket.opened).toHaveLength(1);
    await advance(1);
    expect(FakeSocket.opened).toHaveLength(2);

    latest().serverClose();
    await advance(1999);
    expect(FakeSocket.opened).toHaveLength(2);
    await advance(1);
    expect(FakeSocket.opened).toHaveLength(3);

    latest().serverClose();
    await advance(2999);
    expect(FakeSocket.opened).toHaveLength(3);
    await advance(1);
    expect(FakeSocket.opened).toHaveLength(4);

    latest().serverClose();
    await advance(2999);
    expect(FakeSocket.opened).toHaveLength(4);
    await advance(1);
    expect(FakeSocket.opened).toHaveLength(5);
  });

  it('scales the delay by the jitter it is given', async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(1);
    const socket = open({ reconnectDelay: 1000, maxReconnectDelay: 1000, jitter: 0.5 });
    await socket.connect();
    latest().open();

    latest().serverClose();

    vi.advanceTimersByTime(1499);
    expect(FakeSocket.opened).toHaveLength(1);

    vi.advanceTimersByTime(1);
    await flushPromises();
    expect(FakeSocket.opened).toHaveLength(2);
  });

  it('gives up after the retries it is allowed', async () => {
    vi.useFakeTimers();
    const socket = open({ reconnectDelay: 1000, maxRetries: 2 });
    await socket.connect();

    for (let attempt = 0; attempt < 5; attempt += 1) {
      latest().serverClose();
      vi.advanceTimersByTime(10000);
      await flushPromises();
    }

    expect(FakeSocket.opened).toHaveLength(3);
  });

  it('never reconnects when reconnection is off', async () => {
    vi.useFakeTimers();
    const socket = open({ reconnect: false });
    await socket.connect();

    latest().serverClose();
    vi.advanceTimersByTime(60000);
    await flushPromises();

    expect(FakeSocket.opened).toHaveLength(1);
    expect(socket.status.value).toBe('disconnected');
  });

  it('stops reconnecting once it is closed', async () => {
    vi.useFakeTimers();
    const socket = open({ reconnectDelay: 1000 });
    await socket.connect();
    latest().open();

    latest().serverClose();
    socket.close();

    vi.advanceTimersByTime(60000);
    await flushPromises();

    expect(FakeSocket.opened).toHaveLength(1);
    expect(socket.status.value).toBe('disconnected');
  });

  it('replaces the socket on a manual reconnect', async () => {
    const socket = open();
    await socket.connect();
    latest().open();
    const first = latest();

    await socket.reconnect();

    expect(FakeSocket.closed).toEqual(['ws://example.test/room']);
    expect(FakeSocket.opened).toHaveLength(2);
    expect(first.onopen).toBeNull();
  });

  it('awaits the hook before it builds the socket, and reads the url after it', async () => {
    const order: string[] = [];
    const token = ref('old');
    const socket = open(
      {
        beforeConnect: async () => {
          order.push('before');
          await nextTick();
          token.value = 'new';
        },
        watchUrl: false,
      },
      () => `ws://example.test/room?token=${token.value}`,
    );

    await socket.connect();

    expect(order).toEqual(['before']);
    expect(FakeSocket.opened).toEqual(['ws://example.test/room?token=new']);
  });

  it('treats a throwing hook as a failed attempt', async () => {
    vi.useFakeTimers();
    const onError = vi.fn();
    const socket = open({ reconnectDelay: 1000, onError, beforeConnect: () => Promise.reject(new Error('nope')) });

    await socket.connect();

    expect(FakeSocket.opened).toEqual([]);
    expect(socket.status.value).toBe('error');
    expect(onError).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1000);
    await flushPromises();
    expect(socket.status.value).toBe('error');
  });

  it('follows the url and reconnects when it changes', async () => {
    const url = ref('ws://example.test/a');
    let socket!: ReturnType<typeof useWebSocket>;
    scope = effectScope();
    scope.run(() => {
      socket = useWebSocket(url);
    });
    await socket.connect();
    latest().open();

    url.value = 'ws://example.test/b';
    await nextTick();
    await flushPromises();

    expect(FakeSocket.opened).toEqual(['ws://example.test/a', 'ws://example.test/b']);
  });

  it('leaves the url out of its watch when told to', async () => {
    const url = ref('ws://example.test/a');
    let socket!: ReturnType<typeof useWebSocket>;
    scope = effectScope();
    scope.run(() => {
      socket = useWebSocket(url, { watchUrl: false });
    });
    await socket.connect();
    latest().open();

    url.value = 'ws://example.test/b';
    await nextTick();
    await flushPromises();

    expect(FakeSocket.opened).toEqual(['ws://example.test/a']);
  });

  it('closes the socket when the scope goes away', async () => {
    vi.useFakeTimers();
    const socket = open({ reconnectDelay: 1000 });
    await socket.connect();
    latest().open();

    scope.stop();
    vi.advanceTimersByTime(60000);
    await flushPromises();

    expect(FakeSocket.closed).toEqual(['ws://example.test/room']);
    expect(FakeSocket.opened).toHaveLength(1);
    expect(socket.status.value).toBe('disconnected');
  });
});
