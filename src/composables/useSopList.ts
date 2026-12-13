import { getSops, type ApiSopDto } from '@/api';
import { ref } from 'vue';

const sops = ref<ApiSopDto[]>([]);
let loaded = false;
let inFlight: Promise<void> | null = null;

async function load(): Promise<void> {
  if (loaded || inFlight) {
    await inFlight;
    return;
  }

  inFlight = (async () => {
    try {
      const result = await getSops();

      if (result.error || !result.data) {
        return;
      }
      sops.value = result.data.items ?? [];
      loaded = true;
    } catch {
    } finally {
      inFlight = null;
    }
  })();

  await inFlight;
}

export function resetSopList(): void {
  sops.value = [];
  loaded = false;
  inFlight = null;
}

export function useSopList() {
  return { sops, load };
}
