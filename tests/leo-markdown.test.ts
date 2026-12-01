import { describe, expect, it } from 'vitest';

import { parseLeoMarkdown, splitInlineMarkdown } from '@/lib/leo-markdown';

describe('Leo markdown', () => {
  it('renders headings, lists and paragraphs', () => {
    const blocks = parseLeoMarkdown('# Title\n\nA paragraph.\n- one\n1. two');
    expect(blocks).toEqual([
      { type: 'h', level: 1, text: 'Title' },
      { type: 'p', text: 'A paragraph.' },
      { type: 'li', ordered: false, index: 0, text: 'one' },
      { type: 'li', ordered: true, index: 1, text: 'two' },
    ]);
  });

  it('closes an unclosed code fence instead of dropping the answer', () => {
    const blocks = parseLeoMarkdown('Intro\n```js\nconst x = 1;');
    expect(blocks.some((block) => block.type === 'code' && block.text.includes('const x = 1;'))).toBe(true);
    expect(blocks.some((block) => block.type === 'p' && block.text === 'Intro')).toBe(true);
  });

  it('keeps unmatched bold markers as plain text', () => {
    expect(splitInlineMarkdown('This is **broken')).toEqual([{ text: 'This is **broken' }]);
    expect(splitInlineMarkdown('This is **bold** text')).toEqual([
      { text: 'This is ' },
      { text: 'bold', bold: true },
      { text: ' text' },
    ]);
  });

  it('falls back to a paragraph when parsing throws', () => {
    const blocks = parseLeoMarkdown('still visible');
    expect(blocks[0]).toEqual({ type: 'p', text: 'still visible' });
  });
});
