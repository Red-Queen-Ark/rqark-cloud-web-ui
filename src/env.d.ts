declare module '*.vue' {
  import type { DefineComponent } from 'vue';
  const component: DefineComponent<object, object, unknown>;
  export default component;
}

interface ImportMetaEnv {
  readonly VITE_APP_NAME: string;
  readonly VITE_APP_DESCRIPTION: string;

  readonly VITE_API_BASE_URL?: string;

  readonly VITE_API_PROXY_TARGET?: string;

  readonly VITE_AGENT_API_BASE_URL?: string;

  readonly VITE_AGENT_API_PROXY_TARGET?: string;

  readonly VITE_API_SPEC_URL?: string;

  readonly BASE_URL: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module 'virtual:pwa-register' {
  import type { RegisterSWOptions } from 'vite-plugin-pwa';

  export function registerSW(options?: RegisterSWOptions): (reloadPage?: boolean) => void;
}
