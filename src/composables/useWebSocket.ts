import { getCurrentScope, isRef, onScopeDispose, ref, shallowRef, toValue, watch } from 'vue';
import type { MaybeRefOrGetter } from 'vue';

export type WebSocketStatus = 'idle' | 'connecting' | 'connected' | 'disconnected' | 'error';

export interface UseWebSocketOptions {
  reconnect?: boolean;
  reconnectDelay?: number;
  maxReconnectDelay?: number;
  maxRetries?: number;
  jitter?: number;
  watchUrl?: boolean;
  beforeConnect?: () => void | Promise<void>;
  onOpen?: () => void;
  onMessage?: (event: MessageEvent) => void;
  onClose?: (event: CloseEvent) => void;
  onError?: (event: Event) => void;
}

export type WebSocketSendData = string | Blob | BufferSource;

export type WebSocketUrl = MaybeRefOrGetter<string>;

export function useWebSocket(url: WebSocketUrl = '', options: UseWebSocketOptions = {}) {
  const {
    reconnect = true,
    reconnectDelay = 2000,
    maxReconnectDelay = 30000,
    maxRetries = Infinity,
    jitter = 0,
    watchUrl = true,
    beforeConnect,
    onOpen,
    onMessage,
    onClose,
    onError,
  } = options;

  const ws = shallowRef<WebSocket | null>(null);
  const status = ref<WebSocketStatus>('idle');
  const connected = ref(false);
  const lastMessage = shallowRef<MessageEvent['data'] | null>(null);
  const lastError = shallowRef<unknown>(null);

  let retries = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let closedByUser = false;

  const messageHandlers = new Set<(event: MessageEvent) => void>();

  function onmessage(callback: (event: MessageEvent) => void): () => void {
    messageHandlers.add(callback);
    return () => {
      messageHandlers.delete(callback);
    };
  }

  function clearTimer() {
    if (timer === null) {return;}
    clearTimeout(timer);
    timer = null;
  }

  function teardown(code?: number, reason?: string) {
    const socket = ws.value;
    ws.value = null;
    connected.value = false;
    if (!socket) {return;}
    socket.onopen = null;
    socket.onmessage = null;
    socket.onerror = null;
    socket.onclose = null;
    if (socket.readyState === WebSocket.CONNECTING || socket.readyState === WebSocket.OPEN) {
      socket.close(code, reason);
    }
  }

  function jitteredDelay(attempt: number): number {
    const base = Math.min(reconnectDelay * 2 ** attempt, maxReconnectDelay);
    if (jitter === 0) {return base;}
    const factor = 1 + (Math.random() * 2 - 1) * jitter;
    return base * factor;
  }

  function scheduleReconnect() {
    if (!reconnect || closedByUser || retries >= maxRetries) {return;}
    clearTimer();
    const delay = jitteredDelay(retries);
    retries += 1;
    timer = setTimeout(() => {
      timer = null;
      void connect();
    }, delay);
  }

  async function connect(): Promise<void> {
    const target = toValue(url);

    if (!target) {
      status.value = 'idle';
      return;
    }

    const current = ws.value;
    if (current && (current.readyState === WebSocket.CONNECTING || current.readyState === WebSocket.OPEN)) {
      return;
    }

    closedByUser = false;
    clearTimer();
    status.value = 'connecting';

    try {
      await beforeConnect?.();
    } catch (e) {
      lastError.value = e;
      connected.value = false;
      status.value = 'error';
      onError?.(e as Event);
      scheduleReconnect();
      return;
    }

    const finalTarget = toValue(url);
    if (!finalTarget) {
      status.value = 'idle';
      return;
    }

    const latest = ws.value;
    if (latest && (latest.readyState === WebSocket.CONNECTING || latest.readyState === WebSocket.OPEN)) {
      return;
    }

    let socket: WebSocket;
    try {
      socket = new WebSocket(finalTarget);
    } catch (e) {
      lastError.value = e;
      connected.value = false;
      status.value = 'error';
      onError?.(e as Event);
      scheduleReconnect();
      return;
    }

    ws.value = socket;

    socket.onopen = () => {
      if (ws.value !== socket) {return;}
      connected.value = true;
      status.value = 'connected';
      retries = 0;
      onOpen?.();
    };

    socket.onmessage = (event) => {
      if (ws.value !== socket) {return;}
      lastMessage.value = event.data;
      onMessage?.(event);
      for (const handler of messageHandlers) {handler(event);}
    };

    socket.onerror = (event) => {
      if (ws.value !== socket) {return;}
      lastError.value = event;
      status.value = 'error';
      onError?.(event);
    };

    socket.onclose = (event) => {
      if (ws.value === socket) {
        ws.value = null;
        connected.value = false;
        status.value = 'disconnected';
      }
      onClose?.(event);
      scheduleReconnect();
    };
  }

  async function reconnectNow() {
    closedByUser = false;
    clearTimer();
    retries = 0;
    teardown();
    status.value = 'idle';
    await connect();
  }

  function send(data: WebSocketSendData): boolean {
    const socket = ws.value;
    if (!socket || socket.readyState !== WebSocket.OPEN) {return false;}
    socket.send(data);
    return true;
  }

  function close(code?: number, reason?: string) {
    closedByUser = true;
    clearTimer();
    retries = 0;
    teardown(code, reason);
    status.value = 'disconnected';
  }

  if (watchUrl && (isRef(url) || typeof url === 'function')) {
    watch(
      () => toValue(url),
      (next, prev) => {
        if (next === prev) {return;}
        void reconnectNow();
      },
    );
  }

  if (getCurrentScope()) {
    onScopeDispose(close);
  }

  return {
    ws,
    status,
    connected,
    lastMessage,
    lastError,
    connect,
    reconnect: reconnectNow,
    send,
    close,
    onmessage,
  };
}
