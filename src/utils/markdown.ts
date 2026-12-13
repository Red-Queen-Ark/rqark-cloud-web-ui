import DOMPurify from 'dompurify';
import { marked } from 'marked';

export function renderMarkdown(source?: string | null): string {
  if (!source) {
    return '';
  }

  return DOMPurify.sanitize(marked.parse(source, { breaks: true, async: false }) as string);
}
