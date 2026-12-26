import PageTop from './PageTop';

/** Page top shared by the header and footer pages. Icons are kept out of the headline area. */
export default function PublicPageHero({ title, soft, description, eyebrow, children }) {
  return (
    <PageTop title={title} soft={soft} description={description} eyebrow={eyebrow}>
      {children && <div className="info-header-detail">{children}</div>}
    </PageTop>
  );
}
