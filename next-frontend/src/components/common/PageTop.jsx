import Headline from './Headline';
import IconGlyph from './IconGlyph';

/**
 * Top of every page: headline on the left, intro and buttons on the right on desktop,
 * one column below 1000px. Sits on the shared page edges. `read`: one centered column
 * at every width, for pages people read (.tv-read).
 */
export default function PageTop({
  title,
  soft,
  description,
  eyebrow,
  icon,
  iconColor = 'var(--icon-nature)',
  back,
  actions,
  children,
  id,
  size = 'lg',
  shell = true,
  read = false,
  className = '',
}) {
  const hasSide = Boolean(description || actions || children);
  // Long intros beside a short headline get a wider column, so they don't tower over it.
  const isLong = typeof description === 'string' && description.length > 170 && title.length <= 24;
  const top = (
    <div id={id} className={`tv-top ${read ? 'tv-read' : hasSide ? '' : 'tv-top--single'} ${isLong && !read ? 'tv-top--long' : ''} ${className}`.trim()}>
      <div className="min-w-0">
        {back}
        {eyebrow && (
          <p className="tv-eyebrow">
            {icon && <IconGlyph name={icon} className="h-4 w-4" style={{ color: iconColor }} />}
            {eyebrow}
          </p>
        )}
        <h1 className={`tv-h1 ${size === 'text' ? 'tv-h1--text' : ''}`.trim()}>
          <Headline text={title} soft={soft} />
        </h1>
      </div>
      {hasSide && (
        <div className="tv-top__side">
          {description && <p className="tv-lead">{description}</p>}
          {children}
          {actions && <div className="tv-top__actions flex flex-wrap gap-2">{actions}</div>}
        </div>
      )}
    </div>
  );

  return shell ? <div className="public-shell">{top}</div> : top;
}
