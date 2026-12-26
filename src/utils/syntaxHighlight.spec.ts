import { afterEach, describe, expect, it, vi } from 'vitest';

describe('syntaxHighlight', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('stays quiet in a browser without the CSS Custom Highlight API', async () => {
    vi.stubGlobal('CSS', {});
    vi.stubGlobal('Highlight', undefined);

    const { syntaxHighlightSupported, scheduleSyntaxHighlight } = await import('./syntaxHighlight');

    expect(syntaxHighlightSupported()).toBe(false);
    expect(() => scheduleSyntaxHighlight()).not.toThrow();
  });

  it('schedules a highlight when the API is present', async () => {
    const highlightAll = vi.fn().mockResolvedValue([]);
    vi.doMock('microlighter', () => ({ highlightAll }));
    vi.stubGlobal('CSS', { highlights: new Map() });
    vi.stubGlobal('Highlight', { set: (): Set<never> => new Set() });
    vi.useFakeTimers();

    const { syntaxHighlightSupported, scheduleSyntaxHighlight } = await import('./syntaxHighlight');

    expect(syntaxHighlightSupported()).toBe(true);
    scheduleSyntaxHighlight();
    await vi.advanceTimersByTimeAsync(200);
    expect(highlightAll).toHaveBeenCalledTimes(1);

    vi.useRealTimers();
    vi.doUnmock('microlighter');
  });
});
