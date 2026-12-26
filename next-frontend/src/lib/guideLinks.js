const GUIDE_LINK = /\[([^\]]+)\]\((\/[^)\s]*)\)/g;

/**
 * Split guide copy into plain text and internal links written as [label](/path).
 * @param {string} text
 * @returns {{ text: string; href?: string }[]}
 */
export function splitGuideLinks(text) {
  const parts = [];
  let last = 0;
  for (const match of text.matchAll(GUIDE_LINK)) {
    if (match.index > last) parts.push({ text: text.slice(last, match.index) });
    parts.push({ text: match[1], href: match[2] });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}
