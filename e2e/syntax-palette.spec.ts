import { expect, test } from '@playwright/test';

const FAMILIES = ['base', 'gqs', 'redqueen', 'eva', 'matrix'] as const;

const TOKENS = ['comment', 'keyword', 'operator', 'string', 'constant', 'function', 'type', 'variable', 'property', 'tag', 'selector'];

for (const family of FAMILIES) {
  for (const mode of ['light', 'dark'] as const) {
    test(`every token reads against its own surface: ${family}-${mode}`, async ({ page }) => {
      await page.addInitScript(
        ([f, m]) => {
          localStorage.setItem('themeStore', JSON.stringify({ family: f, mode: m }));
        },
        [family, mode],
      );
      await page.goto('/en');
      await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe(`${family}-${mode}`);

      const ratios = await page.evaluate((tokens) => {
        const canvas = document.createElement('canvas');
        canvas.width = 1;
        canvas.height = 1;
        const context = canvas.getContext('2d') as CanvasRenderingContext2D;
        const channels = (color: string) => {
          context.clearRect(0, 0, 1, 1);
          context.fillStyle = '#000';
          context.fillStyle = color;
          context.fillRect(0, 0, 1, 1);
          const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
          return { r, g, b };
        };
        const luminance = ({ r, g, b }: { r: number; g: number; b: number }) => {
          const channel = (value: number) => {
            const scaled = value / 255;
            return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
          };
          return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
        };
        const contrast = (first: string, second: string) => {
          const a = luminance(channels(first));
          const b = luminance(channels(second));
          const [hi, lo] = a > b ? [a, b] : [b, a];
          return (hi + 0.05) / (lo + 0.05);
        };

        const block = document.createElement('div');
        block.className = 'markdown-body';
        block.innerHTML = '<pre><code class="language-python">def greet(): pass</code></pre>';
        document.body.appendChild(block);
        const pre = block.querySelector('pre') as HTMLElement;
        const surface = getComputedStyle(pre).backgroundColor;

        const ratios = Object.fromEntries(
          tokens.map((token) => {
            const probe = document.createElement('span');
            probe.style.color = `var(--syntax-${token})`;
            pre.appendChild(probe);
            const colour = getComputedStyle(probe).color;
            probe.remove();
            return [token, contrast(colour, surface)];
          }),
        );
        block.remove();
        return ratios;
      }, TOKENS);

      const dim = Object.entries(ratios).filter(([, ratio]) => ratio < 4.5);
      expect(dim).toEqual([]);
    });
  }
}
