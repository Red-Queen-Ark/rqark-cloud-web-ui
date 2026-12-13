import { formatToolDetail, parseToolArguments } from '@/utils/toolDetail';

export type ToolDetailLevel = 'summary' | 'diff' | 'full';

export type ToolState = 'running' | 'ok' | 'error';

export interface ToolSummary {
  detail: string;

  meta: string;
}

export type DiffKind = 'add' | 'del' | 'ctx' | 'meta';

export interface DiffLine {
  kind: DiffKind;
  text: string;
}

export const TOOL_ERROR_PREFIX = 'Error:';

export const CLIP_HEAD = 20;

export const CLIP_TAIL = 5;

const DIFF_CELL_LIMIT = 250_000;

const NO_CONTENT = '(no content)';

function lines(text: string): string[] {
  const split = text.split('\n');
  if (split.length > 0 && split[split.length - 1] === '') {
    split.pop();
  }
  return split;
}

function editCounts(args: Record<string, unknown>): { added: number; removed: number } | null {
  const before = args['old_string'];
  const after = args['new_string'];
  if (typeof before !== 'string' || typeof after !== 'string') {
    return null;
  }
  const ops = diffOps(lines(before), lines(after));
  if (!ops) {
    return null;
  }
  let added = 0;
  let removed = 0;
  for (const op of ops) {
    if (op.kind === 'add') {
      added += 1;
    } else if (op.kind === 'del') {
      removed += 1;
    }
  }
  return { added, removed };
}

interface DiffOp {
  kind: DiffKind;
  text: string;
}

export function toolState(result: ChatToolMessage | undefined): ToolState {
  if (!result) {
    return 'running';
  }
  return result.content.startsWith(TOOL_ERROR_PREFIX) ? 'error' : 'ok';
}

function diffOps(before: string[], after: string[]): DiffOp[] | null {
  if (before.length === 0 && after.length === 0) {
    return [];
  }
  if (before.length * after.length > DIFF_CELL_LIMIT) {
    return [...before.map((text) => ({ kind: 'del' as const, text })), ...after.map((text) => ({ kind: 'add' as const, text }))];
  }

  const rows = before.length;
  const cols = after.length;

  const widths: Uint32Array[] = Array.from({ length: rows + 1 }, () => new Uint32Array(cols + 1));
  for (let i = rows - 1; i >= 0; i -= 1) {
    for (let j = cols - 1; j >= 0; j -= 1) {
      widths[i][j] = before[i] === after[j] ? widths[i + 1][j + 1] + 1 : Math.max(widths[i + 1][j], widths[i][j + 1]);
    }
  }

  const ops: DiffOp[] = [];
  let i = 0;
  let j = 0;
  while (i < rows && j < cols) {
    if (before[i] === after[j]) {
      ops.push({ kind: 'ctx', text: before[i] });
      i += 1;
      j += 1;
    } else if (widths[i + 1][j] >= widths[i][j + 1]) {
      ops.push({ kind: 'del', text: before[i] });
      i += 1;
    } else {
      ops.push({ kind: 'add', text: after[j] });
      j += 1;
    }
  }
  while (i < rows) {
    ops.push({ kind: 'del', text: before[i] });
    i += 1;
  }
  while (j < cols) {
    ops.push({ kind: 'add', text: after[j] });
    j += 1;
  }
  return ops;
}

export function buildToolDiff(call: ChatToolCall): DiffLine[] | null {
  const args = parseToolArguments(call.function.arguments);
  if (!args) {
    return null;
  }

  const path = String(args['path'] ?? '');
  if (call.function.name === 'edit_file') {
    const before = args['old_string'];
    const after = args['new_string'];
    if (typeof before !== 'string' || typeof after !== 'string') {
      return null;
    }
    const ops = diffOps(lines(before), lines(after));
    if (!ops) {
      return null;
    }
    return [{ kind: 'meta', text: `@@ ${path || 'edit_file'} @@` }, ...ops];
  }

  if (call.function.name === 'write_file') {
    const body = args['content'];
    if (typeof body !== 'string') {
      return null;
    }

    return [{ kind: 'meta', text: `@@ ${path || 'write_file'} (new content) @@` }, ...lines(body).map((text) => ({ kind: 'add' as const, text }))];
  }

  return null;
}

export interface ClippedText {
  head: string[];
  tail: string[];
  hidden: number;
}

export function clipResult(text: string, head = CLIP_HEAD, tail = CLIP_TAIL): ClippedText {
  const all = text.replace(/\n+$/, '').split('\n');
  if (all.length <= head + tail) {
    return { head: all, tail: [], hidden: 0 };
  }
  return { head: all.slice(0, head), tail: all.slice(-tail), hidden: all.length - head - tail };
}

function resultLineCount(result: ChatToolMessage | undefined): number {
  if (!result || !result.content.trim()) {
    return 0;
  }
  return lines(result.content).length;
}

function execExitCode(result: ChatToolMessage | undefined): string {
  const match = /^exit code: (-?\d+)/m.exec(result?.content ?? '');
  return match ? match[1] : '';
}

function grepHits(result: ChatToolMessage | undefined): number {
  if (!result) {
    return 0;
  }
  if (result.content.startsWith('No matches')) {
    return 0;
  }
  return lines(result.content).filter((line) => line.trim() !== '').length;
}

export function summariseTool(call: ChatToolCall, result: ChatToolMessage | undefined): ToolSummary {
  const args = parseToolArguments(call.function.arguments);
  if (!args) {
    return { detail: '', meta: '' };
  }
  return { detail: formatToolDetail(call.function.name, args), meta: metaFor(call.function.name, args, result) };
}

function metaFor(name: string, args: Record<string, unknown>, result: ChatToolMessage | undefined): string {
  switch (name) {
    case 'edit_file': {
      const counts = editCounts(args);
      return counts ? `+${counts.added} −${counts.removed}` : '';
    }
    case 'write_file': {
      const body = args['content'];
      const added = typeof body === 'string' ? lines(body).length : 0;
      return added > 0 ? `+${added}` : '';
    }
    case 'read_file': {
      const count = resultLineCount(result);
      return count > 0 ? `${count} lines` : '';
    }
    case 'list_dir': {
      const count = resultLineCount(result);
      return count > 0 ? `${count} entries` : '';
    }
    case 'grep': {
      const hits = grepHits(result);
      return hits > 0 ? `${hits} hits` : '';
    }
    case 'exec':
    case 'shell': {
      const exit = execExitCode(result);
      return exit ? `exit ${exit}` : '';
    }
    default:
      return '';
  }
}

export function resultBody(result: ChatToolMessage): string {
  const text = result.content;
  if (!text.trim()) {
    return NO_CONTENT;
  }
  if (/^exit code: 0\n\(no output\)$/.test(text.trim())) {
    return '(no output)';
  }
  return text;
}
