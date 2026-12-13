export type ChatStatus = 'idle' | 'connecting' | 'connected' | 'error';

export interface ChatStatusSpec {
  dot: string;

  label: string;
}

export const CHAT_STATUS: Record<ChatStatus, ChatStatusSpec> = {
  idle: { dot: '', label: '' },
  connecting: { dot: 'status-warning animate-pulse', label: 'chat.statusConnecting' },
  connected: { dot: 'status-success', label: 'chat.statusConnected' },
  error: { dot: 'status-error', label: 'chat.statusError' },
};
