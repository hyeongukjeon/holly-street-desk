// Atlassian Document Format helpers.

/** Flatten ADF (or a plain string) to text, keeping link targets (map links carry coordinates). */
export function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  const out = [];
  const walk = (n) => {
    if (!n) return;
    if (n.type === 'text') {
      out.push(n.text || '');
      const link = (n.marks || []).find((m) => m.type === 'link');
      if (link?.attrs?.href && link.attrs.href !== n.text) out.push(` ${link.attrs.href} `);
    } else if (n.type === 'inlineCard' || n.type === 'blockCard') out.push(` ${n.attrs?.url || ''} `);
    else if (n.type === 'hardBreak') out.push('\n');
    (n.content || []).forEach(walk);
    if (['paragraph', 'heading', 'listItem'].includes(n.type)) out.push('\n');
  };
  walk(node);
  return out.join('').replace(/\n{3,}/g, '\n\n').trim();
}

/** Minimal ADF document from paragraphs of plain text. */
export function adfDoc(...paragraphs) {
  return {
    type: 'doc',
    version: 1,
    content: paragraphs.filter(Boolean).map((p) => ({ type: 'paragraph', content: [{ type: 'text', text: p }] })),
  };
}
