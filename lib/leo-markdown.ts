export type LeoMarkdownBlock =
  | { type: 'h'; level: number; text: string }
  | { type: 'p'; text: string }
  | { type: 'li'; ordered: boolean; index: number; text: string }
  | { type: 'code'; text: string }
  | { type: 'table'; headers: string[]; rows: string[][] };

export function parseLeoMarkdown(markdown: string): LeoMarkdownBlock[] {
  try {
    return parseBlocks(String(markdown ?? ''));
  } catch {
    const text = String(markdown ?? '').trim();
    return text ? [{ type: 'p', text }] : [];
  }
}

function parseBlocks(markdown: string): LeoMarkdownBlock[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: LeoMarkdownBlock[] = [];
  let code: string[] | null = null;
  let table: string[][] | null = null;

  const flushTable = () => {
    if (!table || table.length < 2) {
      table = null;
      return;
    }
    const headers = table[0] ?? [];
    const rows = table.slice(2);
    blocks.push({ type: 'table', headers, rows });
    table = null;
  };

  for (const raw of lines) {
    if (code) {
      if (raw.trim().startsWith('```')) {
        blocks.push({ type: 'code', text: code.join('\n') });
        code = null;
      } else {
        code.push(raw);
      }
      continue;
    }
    if (raw.trim().startsWith('```')) {
      flushTable();
      code = [];
      continue;
    }
    if (raw.trim().startsWith('|')) {
      const cells = raw
        .split('|')
        .slice(1, -1)
        .map((cell) => cell.trim());
      if (!table) table = [];
      table.push(cells);
      continue;
    }
    flushTable();
    const heading = raw.match(/^(#{1,3})\s+(.*)$/);
    if (heading) {
      blocks.push({ type: 'h', level: heading[1].length, text: heading[2] ?? '' });
      continue;
    }
    const bullet = raw.match(/^\s*[-*]\s+(.*)$/);
    if (bullet) {
      blocks.push({ type: 'li', ordered: false, index: 0, text: bullet[1] ?? '' });
      continue;
    }
    const numbered = raw.match(/^\s*(\d+)\.\s+(.*)$/);
    if (numbered) {
      blocks.push({ type: 'li', ordered: true, index: Number(numbered[1]), text: numbered[2] ?? '' });
      continue;
    }
    if (!raw.trim()) continue;
    blocks.push({ type: 'p', text: raw });
  }
  if (code) blocks.push({ type: 'code', text: code.join('\n') });
  flushTable();
  return blocks;
}

export function splitInlineMarkdown(text: string) {
  const parts: { text: string; bold?: boolean; code?: boolean }[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    if (match.index > last) parts.push({ text: text.slice(last, match.index) });
    const token = match[0];
    if (token.startsWith('**')) parts.push({ text: token.slice(2, -2), bold: true });
    else parts.push({ text: token.slice(1, -1), code: true });
    last = match.index + token.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts.length ? parts : [{ text }];
}
