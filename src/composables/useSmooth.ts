import { onMounted } from 'vue';

export function useSmooth() {
  onMounted(() => {
    document.querySelectorAll('a[href^="#"]').forEach((anchor: Element) => {
      if (anchor instanceof HTMLAnchorElement) {
        anchor.addEventListener('click', (e: Event) => {
          e.preventDefault();

          const target = anchor.getAttribute('href');
          if (target) {
            document.querySelector(target)?.scrollIntoView({
              behavior: 'smooth',
            });
          }
        });
      }
    });
  });
}
