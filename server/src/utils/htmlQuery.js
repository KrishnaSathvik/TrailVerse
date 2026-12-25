/**
 * Small jQuery-style reader for the NPS pages the backend scrapes.
 *
 * Replaces cheerio 1.2.0, whose selector package (cheerio-select 2.1.0) can't
 * run on the patched domutils 4 and has no newer release (GHSA-42h4-gpjh-8xhf,
 * GHSA-qx47-vpjg-465w, GHSA-f3vc-4w2g-4762 and three related advisories).
 * Same parser as cheerio (parse5) and the current css-select, so the four
 * scrapers read pages as before. Only what they use is here: read-only
 * selection, text, attributes and inner HTML.
 */
const { parse, serialize } = require('parse5');
const { adapter: treeAdapter } = require('parse5-htmlparser2-tree-adapter');
const { selectAll } = require('css-select');
const { textContent, nextElementSibling } = require('domutils');

class Selection {
  constructor(nodes) {
    this.nodes = nodes;
    this.length = nodes.length;
    nodes.forEach((node, i) => { this[i] = node; });
  }

  with(nodes) {
    return new Selection([...new Set(nodes)]);
  }

  /** Matching descendants, once each, in page order. */
  find(selector) {
    return this.with(selectAll(selector, this.nodes.flatMap((node) => node.children || [])));
  }

  first() {
    return this.with(this.nodes.slice(0, 1));
  }

  next() {
    return this.with(this.nodes.map((node) => nextElementSibling(node)).filter(Boolean));
  }

  each(fn) {
    this.nodes.forEach((node, i) => fn.call(node, i, node));
    return this;
  }

  toArray() {
    return [...this.nodes];
  }

  text() {
    return this.nodes.map((node) => textContent(node)).join('');
  }

  attr(name) {
    return this.nodes[0]?.attribs?.[name];
  }

  /** Inner HTML of the first match, or null when nothing matched. */
  html() {
    return this.length ? serialize(this.nodes[0], { treeAdapter }) : null;
  }
}

/** @returns {Function} `$(selector)` or `$(node)`, plus `$.root()` */
function load(html) {
  const document = parse(String(html ?? ''), { treeAdapter });
  const root = new Selection([document]);
  const $ = (target) => (typeof target === 'string' ? root.find(target) : new Selection(target ? [target] : []));
  $.root = () => root;
  return $;
}

module.exports = { load };
