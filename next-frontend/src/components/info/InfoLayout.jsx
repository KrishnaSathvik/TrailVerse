import Headline from '@/components/common/Headline';
import IconGlyph from '@/components/common/IconGlyph';
import InfoContents from './InfoContents';

/** Section heading on the left, its text on the right; stacked below 1000px. */
export function InfoSection({ title, soft, lead, icon, iconColor = 'var(--icon-trailie)', as: Heading = 'h2', headingId, id, children, ...rest }) {
  return (
    <section id={id} className="public-shell tv-duo info-part" {...rest}>
      <div>
        {icon && <IconGlyph name={icon} className="mb-3 h-6 w-6" style={{ color: iconColor }} />}
        <Heading id={headingId} className="info-h2"><Headline text={title} soft={soft} /></Heading>
        {lead && <p className="info-lead">{lead}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

/** Contents list on the left, chapters on the right to the page edge. */
export function InfoChapters({ contents, className = '', children }) {
  return (
    <div className={`public-shell tv-duo ${className}`.trim()}>
      <InfoContents items={contents} />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function InfoChapter({ id, title, soft, headingId, lead, children }) {
  return (
    <section id={id} className="info-chapter" aria-labelledby={headingId}>
      <h2 id={headingId} className="info-h2"><Headline text={title} soft={soft} /></h2>
      {lead && <p className="info-lead">{lead}</p>}
      {children}
    </section>
  );
}

/** One entry in a list: name on the left, text on the right, a thin line above. */
export function InfoRow({ title, sub, icon, iconColor = 'var(--icon-trailie)', as: Heading = 'h3', children }) {
  return (
    <div className="info-row">
      <div className="flex items-start gap-3">
        {icon && <IconGlyph name={icon} className="mt-1 h-5 w-5" style={{ color: iconColor }} />}
        <div className="min-w-0">
          <Heading className="tv-h3">{title}</Heading>
          {sub && <p className="info-small mt-1">{sub}</p>}
        </div>
      </div>
      <div className="info-text min-w-0">{children}</div>
    </div>
  );
}

/** Closing panel with the page's last buttons. */
export function InfoEnd({ title, soft, as: Heading = 'h2', text, note, children }) {
  return (
    <section className="public-shell info-end">
      <div className="tv-panel">
        <Heading className="info-h2"><Headline text={title} soft={soft} /></Heading>
        <div>
          <p className="info-text">{text}</p>
          {note && <p className="info-small mt-3">{note}</p>}
          <div className="info-end__actions">{children}</div>
        </div>
      </div>
    </section>
  );
}
