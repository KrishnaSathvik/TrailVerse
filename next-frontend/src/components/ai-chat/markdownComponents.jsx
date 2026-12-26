import React from 'react';

/**
 * Stable ReactMarkdown component map — recreated only when parkImageUrls changes.
 */
export function buildMarkdownComponents(parkImageUrls) {
  const parkUrls = parkImageUrls instanceof Set ? parkImageUrls : new Set(parkImageUrls || []);

  return {
    h1: ({ children }) => <h1 className="text-xl sm:text-2xl font-medium mb-3 mt-2 break-words">{children}</h1>,
    h2: ({ children }) => (
      <h2 className="mt-6 mb-2 text-lg font-medium leading-snug sm:text-xl break-words">
        {children}
      </h2>
    ),
    h3: ({ children }) => (
      <h3 className="mt-5 mb-1.5 text-base font-medium leading-snug sm:text-lg break-words">
        {children}
      </h3>
    ),
    strong: ({ children }) => <strong className="font-medium break-words">{children}</strong>,
    em: ({ children }) => <em className="italic break-words">{children}</em>,
    p: ({ children, node }) => {
      const hasImage = node?.children?.some((c) => c.tagName === 'img');
      const Tag = hasImage ? 'div' : 'p';
      return (
        <Tag
          className="mb-3 text-base leading-7 break-words"
          style={{ overflowWrap: 'break-word', wordBreak: 'break-word' }}
        >
          {children}
        </Tag>
      );
    },
    br: () => <br />,
    ul: ({ children }) => (
      <ul
        className="my-3 ml-5 list-disc space-y-1.5 text-base leading-7 break-words"
        style={{ color: 'var(--text-primary)' }}
      >
        {children}
      </ul>
    ),
    ol: ({ children }) => (
      <ol
        className="my-3 ml-5 list-decimal space-y-1.5 text-base leading-7 break-words"
        style={{ color: 'var(--text-primary)' }}
      >
        {children}
      </ol>
    ),
    li: ({ children }) => (
      <li
        className="break-words"
        style={{
          color: 'var(--text-primary)',
          markerColor: 'var(--text-primary)',
          overflowWrap: 'break-word',
          wordBreak: 'break-word',
        }}
      >
        {children}
      </li>
    ),
    code: ({ children, className }) => {
      const isInline = !className;
      return isInline ? (
        <code className="px-1 rounded text-sm" style={{ backgroundColor: 'var(--surface-hover)' }}>
          {children}
        </code>
      ) : (
        <code
          className="block p-2 rounded text-sm overflow-x-auto mb-2"
          style={{ backgroundColor: 'var(--surface-hover)' }}
        >
          {children}
        </code>
      );
    },
    pre: ({ children }) => (
      <pre className="p-2 rounded overflow-x-auto mb-2 text-sm" style={{ backgroundColor: 'var(--surface-hover)' }}>
        {children}
      </pre>
    ),
    a: ({ href, children }) => {
      if (href?.startsWith('/parks/')) {
        return (
          <a href={href} className="underline" style={{ color: 'var(--link)', textDecoration: 'underline' }}>
            {children}
          </a>
        );
      }
      return (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
          style={{ color: 'var(--link)' }}
        >
          {children}
        </a>
      );
    },
    img: ({ src, alt }) => {
      if (parkUrls.has(src)) return null;
      return (
        <img
          src={src}
          alt={alt || 'Photo'}
          className="rounded-[20px] my-3 w-full max-w-sm object-cover"
          style={{ aspectRatio: '4/3', backgroundColor: 'var(--surface-hover)' }}
          loading="eager"
          decoding="async"
          onError={(e) => {
            e.target.style.display = 'none';
          }}
        />
      );
    },
    hr: () => <hr className="my-4" style={{ borderColor: 'var(--border)' }} />,
    blockquote: ({ children }) => (
      <blockquote
        className="my-4 border-0 border-l-2 border-[var(--border-hover)] py-1 pl-4 text-base not-italic leading-7 break-words text-[var(--text-secondary)]"
      >
        {children}
      </blockquote>
    ),
    table: ({ children }) => (
      <div
        className="my-3 w-fit max-w-full overflow-x-auto border-y [-webkit-overflow-scrolling:touch] [&_table]:!my-0"
        style={{ borderColor: 'var(--border)' }}
      >
        <table className="w-max min-w-[34rem] border-collapse text-sm !my-0">
          {children}
        </table>
      </div>
    ),
    th: ({ children }) => (
      <th
        className="border-x-0 border-b py-3 pl-0 pr-4 font-medium text-left align-top text-[0.9375rem] last:min-w-[9rem] last:max-w-[14rem] last:whitespace-normal [&:not(:last-child)]:whitespace-nowrap"
        style={{ borderColor: 'var(--border)', color: 'var(--text-tertiary)' }}
      >
        {children}
      </th>
    ),
    td: ({ children }) => (
      <td
        className="border-x-0 border-b py-3 pl-0 pr-4 align-top text-[0.9375rem] last:min-w-[9rem] last:max-w-[14rem] last:whitespace-normal last:leading-snug [&:not(:last-child)]:whitespace-nowrap"
        style={{ borderColor: 'var(--border)' }}
      >
        {children}
      </td>
    ),
  };
}
