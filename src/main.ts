import { createApp } from 'vue';
import './pwa';
import './style.css';
import App from './App.vue';
import { i18n } from './i18n';
import router from './routes/routes';
import pinia from './stores';
import { useThemeStore } from './stores/themeStore';
import { useAuthStore } from './stores/authStore';
import { setupApiClient } from '@/api-client/runtime';
import { initRuntimeConfig } from '@/config/runtime';
import { onAuthSessionChange } from '@/utils/authSession';
import { applyIOSStandaloneClass } from '@/utils/iosStandalone';
import { dismissBootSplash } from '@/utils/bootSplash';

const app = createApp(App);
app.use(i18n);
app.use(pinia);

initRuntimeConfig().then(() => {
  setupApiClient({
    onSessionExpired: () => {
      const lang = (router.currentRoute.value.params.lang as string) || 'en';
      void router.replace({ name: 'login', params: { lang } });
    },
  });

  app.use(router);
  app.mount('#app');

  const bootedAt = performance.now();
  void Promise.race([router.isReady(), new Promise((resolve) => setTimeout(resolve, 4000))]).then(() => {
    requestAnimationFrame(() => dismissBootSplash({ shownAt: bootedAt }));
  });
});

onAuthSessionChange((event) => {
  const auth = useAuthStore();
  if (event.type === 'tokens') {
    auth.adoptTokens(event.pair);
    return;
  }
  auth.clearSession();
  const lang = (router.currentRoute.value.params.lang as string) || 'en';
  void router.replace({ name: 'login', params: { lang } });
});

applyIOSStandaloneClass();

useThemeStore().init();
