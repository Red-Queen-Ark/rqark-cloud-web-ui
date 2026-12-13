import { ref } from 'vue';
import { agentApiUrl } from '@/config/agentApi';
import { apiFetch } from '@/config/runtime';

const PROBE_TIMEOUT_MS = 3000;

const available = ref(false);
let probed = false;
let inFlight: Promise<void> | null = null;

async function load(): Promise<void> {
  if (probed || inFlight) {
    await inFlight;
    return;
  }

  inFlight = (async () => {
    try {
      const response = await apiFetch(agentApiUrl('/asr/health'), { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
      available.value = response.ok;
    } catch {
      available.value = false;
    } finally {
      probed = true;
      inFlight = null;
    }
  })();

  await inFlight;
}

export function resetSpeechAvailability(): void {
  available.value = false;
  probed = false;
  inFlight = null;
}

export function useSpeechAvailability() {
  return { available, load };
}
