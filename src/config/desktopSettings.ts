import { Call } from '@wailsio/runtime';
import type { ServerConfig } from '@/config/runtime';

export async function loadServerConfig(): Promise<ServerConfig> {
  return (await Call.ByName('main.SettingsService.Load')) as ServerConfig;
}

export async function saveServerConfig(config: ServerConfig): Promise<void> {
  await Call.ByName('main.SettingsService.Save', config);
}
