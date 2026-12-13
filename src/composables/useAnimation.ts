import { onMounted, ref } from 'vue';

export function useAnimation(idName: string) {
  onMounted(() => {
    const threshold = ref(0.1);
    if (window.matchMedia('(max-width: 768px)').matches) {
      threshold.value = 0.05;
    } else {
      threshold.value = 0.4;
    }
    const animatedDiv: HTMLElement = document.getElementById(idName) as HTMLElement;
    animatedDiv.classList.add('combined-animation');

    animatedDiv.querySelectorAll('*').forEach((child) => {
      child.classList.add('item');
    });
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            animatedDiv.classList.add('animate');

            observer.unobserve(animatedDiv);
          }
        });
      },
      {
        threshold: threshold.value,
      },
    );

    observer.observe(animatedDiv);
  });
}
