/** One profile section: its name, a line about it, and its main action. */
export default function ProfilePanel({ tab, title, description, actions, children }) {
  return (
    <div id={`profile-panel-${tab}`} role="tabpanel" aria-labelledby={`profile-tab-${tab}`} className="min-w-0">
      <div className="profile-panel__head">
        <div className="min-w-0">
          <h3 className="tv-h2">{title}</h3>
          <p>{description}</p>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

export function ProfileEmpty({ title, icon: Icon, iconColor = 'var(--icon-nature)', children, as: Heading = 'h3' }) {
  return (
    <div className="tv-panel">
      {Icon && <Icon className="mb-3 h-6 w-6" style={{ color: iconColor }} aria-hidden="true" />}
      <Heading className="tv-h3">{title}</Heading>
      <p className="mt-2 text-base" style={{ color: 'var(--text-secondary)' }}>{children}</p>
    </div>
  );
}
