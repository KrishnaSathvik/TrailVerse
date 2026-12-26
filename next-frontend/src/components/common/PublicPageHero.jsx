import PageTop from './PageTop';

/** Page top shared by the header and footer pages. The optional icon sits before the small label, never in the headline. */
export default function PublicPageHero({ title, soft, description, eyebrow, icon, iconColor, read, children }) {
  return (
    <PageTop title={title} soft={soft} description={description} eyebrow={eyebrow} icon={icon} iconColor={iconColor} read={read}>
      {children && <div className="mt-5">{children}</div>}
    </PageTop>
  );
}
