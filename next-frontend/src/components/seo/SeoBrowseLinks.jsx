import {
  SEO_ACTIVITY_LINKS,
  SEO_FEATURED_PARKS,
  SEO_INTENT_LINKS,
  SEO_STATE_LINKS,
  SEO_TYPE_LINKS,
  seoParkHref,
} from '@/lib/seoBrowseHub';
import ReturnLink from '@/components/common/ReturnLink';

const GROUPS = [
  { title: 'Browse by state', links: SEO_STATE_LINKS },
  { title: 'Browse by activity', links: SEO_ACTIVITY_LINKS },
  { title: 'Browse by park type', links: SEO_TYPE_LINKS },
  { title: 'Parks by trip style', links: SEO_INTENT_LINKS },
];

function LinkList({ links, fromPath, className }) {
  return (
    <ul className={className}>
      {links.map((link) => (
        <li key={link.href}>
          <ReturnLink href={link.href} fromPath={fromPath}>
            {link.label}
          </ReturnLink>
        </li>
      ))}
    </ul>
  );
}

/**
 * Crawlable browse links, used in server-rendered SEO shells.
 * `compact` lists parks (hidden on /map); otherwise the state, activity, type and trip-style groups.
 * @param {{ parks?: Array<{ fullName?: string, name?: string }>, compact?: boolean, limit?: number | null, className?: string, fromPath?: string }} props
 */
export default function SeoBrowseLinks({ parks, compact = false, limit = 8, className = '', fromPath }) {
  if (compact) {
    const parkLinks = (parks?.length ? parks : SEO_FEATURED_PARKS).map((park) => ({
      href: seoParkHref(park.fullName || park.name),
      label: park.fullName || park.name,
    }));
    return (
      <nav aria-label="Browse parks and sites" className={className}>
        <LinkList
          links={limit == null ? parkLinks : parkLinks.slice(0, limit)}
          fromPath={fromPath}
          className="flex flex-wrap gap-x-4 gap-y-2 text-sm"
        />
      </nav>
    );
  }

  return (
    <nav aria-label="Browse parks and sites" className={className}>
      {GROUPS.map(({ title, links }) => (
        <div key={title} className="min-w-0">
          <h3>{title}</h3>
          <LinkList links={links} fromPath={fromPath} />
        </div>
      ))}
    </nav>
  );
}
