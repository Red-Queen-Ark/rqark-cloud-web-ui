const SPLASH_ID = 'boot-splash';

const FADE_MS = 160;

const MIN_VISIBLE_MS = 450;

export interface DismissOptions {
  doc?: Document;

  shownAt?: number;
}

export function dismissBootSplash({ doc = document, shownAt }: DismissOptions = {}): void {
  const splash = doc.getElementById(SPLASH_ID);
  if (!splash) {
    return;
  }

  const visibleFor = shownAt === undefined ? 0 : performance.now() - shownAt;
  const wait = Math.max(0, MIN_VISIBLE_MS - visibleFor);
  const remove = () => {
    splash.classList.add('is-going');
    setTimeout(() => splash.remove(), FADE_MS);
  };

  if (wait === 0) {
    remove();
    return;
  }
  setTimeout(remove, wait);
}
