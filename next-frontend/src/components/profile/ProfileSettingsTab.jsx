import { ChevronRight, Download, Shield, Trash2 } from '@components/icons';
import Spinner from '@components/common/Spinner';
import ProfilePanel from './ProfilePanel';

function StatusNote({ tone, children, actions }) {
  return (
    <div className="acct-note" data-tone={tone} role={tone === 'danger' ? 'alert' : 'status'}>
      <div className="flex items-center gap-2">{children}</div>
      {actions && <div className="acct-note__actions">{actions}</div>}
    </div>
  );
}

const SETTINGS = [
  { id: 'emailNotifications', label: 'Blog Notifications', description: 'Receive blog post updates via email' },
];

export default function ProfileSettingsTab({
  preferences,
  email,
  onToggle,
  onUnsubscribe,
  onRetryEmail,
  onDismissEmailError,
  privacy,
  onChangePassword,
  onDownloadData,
  onDeleteAccount,
}) {
  return (
    <ProfilePanel
      tab="settings"
      title="Settings"
      description="Manage your account preferences and privacy settings"
    >
      <div className="profile-groups">
        <section>
          <h3>Notifications</h3>
          {email.error && (
            <StatusNote
              tone="danger"
              actions={(
                <>
                  <button type="button" onClick={onRetryEmail} className="tv-more">Retry</button>
                  <button type="button" onClick={onDismissEmailError} className="tv-more">Dismiss</button>
                </>
              )}
            >
              {email.error}
            </StatusNote>
          )}
          {email.message && <StatusNote>{email.message}</StatusNote>}
          {email.loading && <StatusNote><Spinner size={16} />Saving email preferences...</StatusNote>}

          <div className="profile-rows">
            {SETTINGS.map((setting) => (
              <div key={setting.id} className="profile-setting">
                <div className="min-w-0">
                  <h4>{setting.label}</h4>
                  <p>{setting.description}</p>
                </div>
                <label className="profile-switch">
                  <input
                    type="checkbox"
                    aria-label={setting.label}
                    checked={preferences[setting.id]}
                    disabled={email.loading}
                    onChange={(event) => onToggle(setting.id, event.target.checked)}
                    className="sr-only"
                  />
                  <span aria-hidden="true" />
                </label>
              </div>
            ))}
            <div className="profile-setting">
              <div className="min-w-0">
                <h4>Unsubscribe from All Emails</h4>
                <p>Stop receiving all marketing and notification emails</p>
              </div>
              <button
                type="button"
                onClick={onUnsubscribe}
                disabled={email.loading || !preferences.emailNotifications}
                className="tv-btn tv-btn--sm disabled:cursor-not-allowed disabled:opacity-60"
              >
                {!preferences.emailNotifications ? 'Already Unsubscribed' : 'Unsubscribe All'}
              </button>
            </div>
          </div>
        </section>

        <section>
          <h3>Privacy & Security</h3>
          {privacy.error && <StatusNote tone="danger">{privacy.error}</StatusNote>}
          {privacy.message && <StatusNote>{privacy.message}</StatusNote>}
          {privacy.loading && <StatusNote><Spinner size={16} />Processing...</StatusNote>}
          <div className="profile-rows">
            {[
              ['Change Password', onChangePassword, Shield, 'var(--icon-discovery)'],
              ['Download My Data', onDownloadData, Download, 'var(--icon-nature)'],
              ['Delete Account', onDeleteAccount, Trash2, 'var(--error)'],
            ].map(([label, onClick, Icon, color]) => (
              <button
                key={label}
                type="button"
                onClick={onClick}
                disabled={privacy.loading}
                className="profile-action"
                data-tone={label === 'Delete Account' ? 'danger' : undefined}
              >
                <span className="flex items-center gap-3"><Icon className="h-5 w-5" style={{ color }} aria-hidden="true" />{label}</span>
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
      </div>
    </ProfilePanel>
  );
}
