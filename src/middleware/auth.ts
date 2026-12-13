import { useAuthStore } from '@/stores/authStore';

export async function isLoggedIn(): Promise<boolean> {
  const authStore = useAuthStore();
  if (!authStore.initialized) {
    return authStore.restoreSession();
  }
  return authStore.isAuthenticated;
}
