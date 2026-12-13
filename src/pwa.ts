import { registerSW } from 'virtual:pwa-register';
import { isDesktop } from '@/config/runtime';

const UPDATE_CHECK_INTERVAL = 60 * 1000;

if (!isDesktop()) {
  registerSW({
    immediate: true,
    onRegisteredSW(_swScriptUrl: string, registration: ServiceWorkerRegistration | undefined) {
      if (!registration) {
        return;
      }
      const checkForUpdate = () => {
        if (document.visibilityState === 'hidden') {
          return;
        }
        registration.update().catch(() => undefined);
      };
      setInterval(checkForUpdate, UPDATE_CHECK_INTERVAL);
      document.addEventListener('visibilitychange', checkForUpdate);
      window.addEventListener('focus', checkForUpdate);
    },
  });
}
