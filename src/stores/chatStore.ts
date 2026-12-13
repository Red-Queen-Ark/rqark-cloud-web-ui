import { defineStore } from 'pinia';
import type { ApiSessionDto } from '@/api';

export interface PendingTurn {
  sessionId: string;
  content: string;
  agent: string;
  provider: string;
  images?: string[];

  projectId?: string | null;
}

export const NEW_SESSION_DRAFT_KEY = 'new-session';

export const useChatStore = defineStore('chatStore', {
  state: () => ({
    pendingTurn: null as PendingTurn | null,
    sessionTitles: {} as Record<string, string>,
    sessionProjects: {} as Record<string, string | null>,
    sessionAgents: {} as Record<string, string>,
    sessionProviders: {} as Record<string, string>,
    activeSessions: {} as Record<string, boolean>,
    sessionDrafts: {} as Record<string, string>,
  }),
  getters: {
    agentFor: (state) => (sessionId: string | undefined) => {
      if (!sessionId) {
        return undefined;
      }
      const chosen = state.sessionAgents[sessionId];
      if (chosen) {
        return chosen;
      }
      return state.pendingTurn?.sessionId === sessionId ? state.pendingTurn.agent : undefined;
    },
    providerFor: (state) => (sessionId: string | undefined) => {
      if (!sessionId) {
        return undefined;
      }
      const chosen = state.sessionProviders[sessionId];
      if (chosen) {
        return chosen;
      }
      return state.pendingTurn?.sessionId === sessionId ? state.pendingTurn.provider : undefined;
    },
  },
  actions: {
    setSessionAgent(sessionId: string, agent: string) {
      this.sessionAgents[sessionId] = agent;
    },
    setSessionProvider(sessionId: string, provider: string) {
      this.sessionProviders[sessionId] = provider;
    },
    setActiveSessions(sessionIds: string[]) {
      this.activeSessions = Object.fromEntries(sessionIds.map((sessionId) => [sessionId, true]));
    },
    isSessionActive(sessionId: string | undefined): boolean {
      return Boolean(sessionId && this.activeSessions[sessionId]);
    },
    setDraft(sessionId: string, text: string) {
      if (text.trim() === '') {
        Reflect.deleteProperty(this.sessionDrafts, sessionId);
        return;
      }
      this.sessionDrafts[sessionId] = text;
    },
    clearDraft(sessionId: string) {
      Reflect.deleteProperty(this.sessionDrafts, sessionId);
    },
    setPendingTurn(turn: PendingTurn) {
      this.pendingTurn = turn;
    },
    takePendingTurn(sessionId: string): PendingTurn | null {
      if (this.pendingTurn?.sessionId !== sessionId) {
        return null;
      }
      const turn = this.pendingTurn;
      this.pendingTurn = null;
      return turn;
    },
    setSessionTitles(sessions: ApiSessionDto[]) {
      this.sessionTitles = Object.fromEntries(sessions.filter((session) => session.id).map((session) => [session.id as string, session.title ?? '']));
    },
    setSessionTitle(sessionId: string, title: string) {
      this.sessionTitles[sessionId] = title;
    },
    setSessionProjects(sessions: ApiSessionDto[]) {
      this.sessionProjects = Object.fromEntries(sessions.filter((session) => session.id).map((session) => [session.id as string, session.project_id ?? null]));
    },
    setSessionProject(sessionId: string, projectId: string | null) {
      this.sessionProjects[sessionId] = projectId;
    },
  },
  persist: { pick: ['sessionDrafts'] },
});
