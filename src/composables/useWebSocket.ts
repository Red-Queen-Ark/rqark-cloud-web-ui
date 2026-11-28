import { getCurrentInstance, isRef, onUnmounted, ref, shallowRef, toValue, watch } from 'vue';
import type { MaybeRefOrGetter } from 'vue';

export type WebSocketStatus = 'idle' | 'connecting' | 'connected' | 'disconnected' | 'error';

export interface UseWebSocketOptions {
  reconnect?: boolean;
  reconnectDelay?: number;
  maxReconnectDelay?: number;
  maxRetries?: number;
  onOpen?: () => void;
  onMessage?: (event: MessageEvent) => void;
  onClose?: (event: CloseEvent) => void;
  onError?: (event: Event) => void;
}

export type WebSocketSendData = string | Blob | BufferSource;

export type WebSocketUrl = MaybeRefOrGetter<string>;

export function useWebSocket(url: WebSocketUrl = '', options: UseWebSocketOptions = {}) {
  const { reconnect = true, reconnectDelay = 2000, maxReconnectDelay = 30000, maxRetries = Infinity, onOpen, onMessage, onClose, onError } = options;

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
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
  }

  function teardown(code?: number, reason?: string) {
    const socket = ws.value;
    ws.value = null;
    connected.value = false;
    if (!socket) return;
    socket.onopen = null;
    socket.onmessage = null;
    socket.onerror = null;
    socket.onclose = null;
    if (socket.readyState === WebSocket.CONNECTING || socket.readyState === WebSocket.OPEN) {
      socket.close(code, reason);
    }
  }

  function scheduleReconnect() {
    if (!reconnect || closedByUser || retries >= maxRetries) return;
    clearTimer();
    const delay = Math.min(reconnectDelay * 2 ** retries, maxReconnectDelay);
    retries += 1;
    timer = setTimeout(() => {
      timer = null;
      connect();
    }, delay);
  }

  function connect() {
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

    let socket: WebSocket;
    try {
      socket = new WebSocket(target);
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
      if (ws.value !== socket) return;
      connected.value = true;
      status.value = 'connected';
      retries = 0;
      onOpen?.();
    };

    socket.onmessage = (event) => {
      if (ws.value !== socket) return;
      lastMessage.value = event.data;
      onMessage?.(event);
      for (const handler of messageHandlers) handler(event);
    };

    socket.onerror = (event) => {
      if (ws.value !== socket) return;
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

  function reconnectNow() {
    closedByUser = false;
    clearTimer();
    retries = 0;
    teardown();
    status.value = 'idle';
    connect();
  }

  function send(data: WebSocketSendData): boolean {
    const socket = ws.value;
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;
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

  if (isRef(url) || typeof url === 'function') {
    watch(
      () => toValue(url),
      (next, prev) => {
        if (next === prev) return;
        reconnectNow();
      },
    );
  }

  if (getCurrentInstance()) {
    onUnmounted(close);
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
