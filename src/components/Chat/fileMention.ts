export interface MentionQuery {
  query: string;

  start: number;
}

export function mentionQuery(textBeforeCaret: string): MentionQuery | null {
  const at = textBeforeCaret.lastIndexOf('@');
  if (at < 0) {
    return null;
  }
  if (at > 0 && !/\s/.test(textBeforeCaret[at - 1])) {
    return null;
  }
  const query = textBeforeCaret.slice(at + 1);
  if (/\s/.test(query)) {
    return null;
  }
  return { query, start: at };
}
