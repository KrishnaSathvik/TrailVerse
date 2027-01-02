/**
 * Reads a .md article file into the admin blog form's fields.
 * Frontmatter at the top fills the details; the body becomes the post's HTML.
 */
import { toKnownBlogCategory } from './blogCategories';

/** "America's 65th Park" becomes "americas-65th-park". */
export const createSlug = (value) =>
  String(value || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/** A quoted YAML value without its quotes; anything else unchanged. */
function unquote(raw) {
  const value = raw.trim();
  if (value.length < 2) return value;
  if (value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1).replace(/\\(["\\/])/g, '$1');
  }
  if (value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/''/g, "'");
  }
  return value;
}

/** Items of `[a, "b, c", 'd']`, keeping commas inside quotes. */
function parseInlineList(raw) {
  const items = raw.slice(1, -1).match(/\s*(?:"(?:\\.|[^"\\])*"|'(?:''|[^'])*'|[^,]+)/g) || [];
  return items.map(unquote).filter(Boolean);
}

function parseFrontmatter(raw) {
  const fields = {};
  const lines = raw.split('\n');

  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(/^([A-Za-z_][\w-]*):(?:\s+(.*))?$/);
    if (!match) continue;
    const [, key, rest = ''] = match;
    const value = rest.trim();

    // What belongs to this key on the lines below it
    const block = [];
    while (i + 1 < lines.length && (/^\s+\S/.test(lines[i + 1]) || /^- /.test(lines[i + 1]))) {
      block.push(lines[i + 1]);
      i += 1;
    }

    if (value.startsWith('[') && value.endsWith(']')) {
      fields[key] = parseInlineList(value);
    } else if (/^[|>][+-]?$/.test(value)) {
      fields[key] = block.map((line) => line.trim()).join(value[0] === '|' ? '\n' : ' ');
    } else if (!value && block.some((line) => /^\s*- /.test(line))) {
      fields[key] = block.filter((line) => /^\s*- /.test(line)).map((line) => unquote(line.replace(/^\s*- /, '')));
    } else {
      fields[key] = unquote(value);
    }
  }

  return fields;
}

function splitFrontmatter(source) {
  const text = String(source || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const match = text.match(/^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n([\s\S]*))?$/);
  if (!match) return { fields: {}, body: text };
  return { fields: parseFrontmatter(match[1]), body: match[2] || '' };
}

function tableToHtml(headerLine, bodyBlock) {
  const parseRow = (row, tag) =>
    '<tr>' + row.replace(/^\||\|$/g, '').split('|')
      .map((cell) => `<${tag}>${cell.trim()}</${tag}>`).join('') + '</tr>';
  const rows = bodyBlock.trim().split('\n')
    .filter((row) => row.trim())
    .map((row) => parseRow(row.trim(), 'td')).join('');
  return `<table><thead>${parseRow(headerLine.trim(), 'th')}</thead>${rows ? `<tbody>${rows}</tbody>` : ''}</table>\n`;
}

export function markdownBodyToHtml(body) {
  let html = body
    .replace(/^#### (.+)$/gm, '<h4>$1</h4>')
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^# (.+)$/gm, '<h1>$1</h1>')
    .replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    // Underscores only count around whole words, so the ones inside web addresses stay
    .replace(/(?<!\w)__(.+?)__(?!\w)/g, '<strong>$1</strong>')
    .replace(/(?<!\w)_(.+?)_(?!\w)/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    // Images before links: both use [text](address)
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1" />')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')
    .replace(/^> (.+)$/gm, '<blockquote>$1</blockquote>')
    .replace(/^[-*_]{3,}$/gm, '<hr />')
    .replace(/(?:^[-*+] .+\n?)+/gm, (list) => `<ul>${list.trim().replace(/^[-*+] (.+)$/gm, '<li>$1</li>')}</ul>\n`)
    .replace(/(?:^\d+\. .+\n?)+/gm, (list) => `<ol>${list.trim().replace(/^\d+\. (.+)$/gm, '<li>$1</li>')}</ol>\n`);

  html = html.replace(
    /^(\|.+\|[ \t]*\n)(\|[ \t]*[-:]+[-| :\t]*\n)((\|.+\|[ \t]*\n?)*)/gm,
    (match, headerLine, separatorLine, bodyBlock) => tableToHtml(headerLine, bodyBlock)
  );

  return html
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => (/^<\/?(h[1-6]|ul|ol|li|blockquote|hr|pre|div|script|table)/.test(line) ? line : `<p>${line}</p>`))
    .join('\n');
}

const asText = (value) => (Array.isArray(value) ? value.join(', ') : String(value ?? '')).trim();
const asList = (value) => (Array.isArray(value) ? value : String(value || '').split(',')).map((item) => item.trim()).filter(Boolean);
/** true or false when the file says so, null when it leaves the setting out. */
const yesOrNo = (value) => (asText(value) ? /^(true|yes)$/i.test(asText(value)) : null);
const sameWords = (a, b) => createSlug(a) === createSlug(b);

export function parseMarkdownArticle(source) {
  const { fields, body } = splitFrontmatter(source);
  const firstHeading = body.match(/^# (.+)$/m)?.[1] || '';
  const title = asText(fields.title) || firstHeading.trim();

  // The page shows the title itself, so the same heading in the text would appear twice
  const text = firstHeading && sameWords(firstHeading, title) ? body.replace(/^# .+$/m, '') : body;

  const excerpt = asText(fields.excerpt) || asText(fields.description);
  const metaDescription = asText(fields.metaDescription || fields.meta_description || fields.seoDescription)
    || (fields.excerpt ? asText(fields.description) : '');

  return {
    title,
    slug: createSlug(asText(fields.slug)) || createSlug(title),
    excerpt,
    metaDescription,
    content: markdownBodyToHtml(text),
    tags: asList(fields.tags),
    category: toKnownBlogCategory(asText(fields.category)),
    categoryInFile: asText(fields.category),
    featuredImage: asText(fields.featuredImage || fields.image),
    featured: yesOrNo(fields.featured),
    seoNoindex: yesOrNo(fields.seoNoindex ?? fields.noindex),
    seoSchema: asText(fields.faqSchema || fields.seo_schema || fields.schema || fields.jsonld),
  };
}
