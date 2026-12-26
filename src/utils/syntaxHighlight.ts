import { highlightAll } from 'microlighter';

const DEBOUNCE_MS = 120;

let timer: ReturnType<typeof setTimeout> | undefined;
let running = false;
let dirty = false;

export function syntaxHighlightSupported(): boolean {
  return typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight !== 'undefined';
}

function flush(): void {
  running = true;
  void highlightAll()
    .catch(() => undefined)
    .finally(() => {
      running = false;
      if (dirty) {
        dirty = false;
        scheduleSyntaxHighlight();
      }
    });
}

export function scheduleSyntaxHighlight(): void {
  if (!syntaxHighlightSupported()) {
    return;
  }
  if (running) {
    dirty = true;
    return;
  }
  if (timer !== undefined) {
    clearTimeout(timer);
  }
  timer = setTimeout(() => {
    timer = undefined;
    flush();
  }, DEBOUNCE_MS);
}
