import Button from '@components/common/Button';
import { FieldMessage, TextField } from '@components/auth/AuthFields';
import { AlertCircle } from '@components/icons';
import ProfileDialog from './ProfileDialog';

export default function DeleteAccountDialog({ form, error, loading, onChange, onSubmit, onClose }) {
  return (
    <ProfileDialog
      title="Delete Account"
      description="Permanently remove your account and all associated data."
      closeLabel="Close delete account dialog"
      onClose={onClose}
      actions={(
        <>
          <Button onClick={onClose} variant="secondary" size="lg">Cancel</Button>
          <Button onClick={onSubmit} disabled={loading} loading={loading} variant="danger" size="lg">
            {loading ? 'Deleting...' : 'Delete Account'}
          </Button>
        </>
      )}
    >
      <p className="acct-note" data-tone="danger">
        <AlertCircle className="mr-1.5 inline h-5 w-5 align-text-bottom" style={{ color: 'var(--error)' }} aria-hidden="true" />
        <strong>Warning:</strong> This action cannot be undone. Your profile, trips, favorites, reviews, and saved history will be permanently deleted.
      </p>
      {error && <div role="alert" className="mb-5"><FieldMessage>{error}</FieldMessage></div>}
      <div className="acct-form">
        <TextField
          label="Enter your password to confirm"
          type="password"
          value={form.password}
          onChange={(event) => onChange({ ...form, password: event.target.value })}
          placeholder="Enter your password"
        />
        <TextField
          label={'Type "DELETE" to confirm'}
          value={form.confirmation}
          onChange={(event) => onChange({ ...form, confirmation: event.target.value })}
          placeholder="Type DELETE to confirm"
        />
      </div>
    </ProfileDialog>
  );
}
