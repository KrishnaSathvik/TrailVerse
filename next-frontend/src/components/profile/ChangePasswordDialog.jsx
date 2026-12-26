import Button from '@components/common/Button';
import { FieldMessage, PasswordStrength, TextField } from '@components/auth/AuthFields';
import ProfileDialog from './ProfileDialog';

const getPasswordStrength = (password) => {
  let strength = 0;
  if (password.length >= 8) strength++;
  if (password.length >= 12) strength++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) strength++;
  if (/\d/.test(password)) strength++;
  if (/[^a-zA-Z0-9]/.test(password)) strength++;

  if (strength <= 2) return { strength, label: 'Weak', color: 'var(--error)' };
  if (strength <= 3) return { strength, label: 'Fair', color: 'var(--icon-travel)' };
  if (strength <= 4) return { strength, label: 'Good', color: 'var(--link)' };
  return { strength, label: 'Strong', color: 'var(--link)' };
};

export default function ChangePasswordDialog({ form, errors, error, loading, onChange, onSubmit, onClose }) {
  const strength = form.newPassword ? getPasswordStrength(form.newPassword) : null;
  const field = (name) => ({
    type: 'password',
    value: form[name],
    onChange: (event) => onChange(name, event.target.value),
    error: errors[name],
  });

  return (
    <ProfileDialog
      title="Change Password"
      description="Update your account security with a new password."
      closeLabel="Close change password dialog"
      onClose={onClose}
      actions={(
        <>
          <Button onClick={onClose} variant="secondary" size="lg">Cancel</Button>
          <Button onClick={onSubmit} disabled={loading} loading={loading} variant="success" size="lg">
            {loading ? 'Changing...' : 'Change Password'}
          </Button>
        </>
      )}
    >
      {error && <div role="alert" className="mb-5"><FieldMessage>{error}</FieldMessage></div>}
      <div className="acct-form">
        <TextField icon="password" {...field('currentPassword')} label="Current Password" revealLabel="current password" placeholder="Enter current password" />
        <TextField icon="password" {...field('newPassword')} label="New Password" revealLabel="new password" placeholder="Enter new password">
          {strength && <PasswordStrength label={strength.label} color={strength.color} percent={(strength.strength / 5) * 100} />}
        </TextField>
        <TextField icon="password" {...field('confirmPassword')} label="Confirm New Password" revealLabel="confirm password" placeholder="Confirm new password">
          {!errors.confirmPassword && form.confirmPassword && form.newPassword === form.confirmPassword && (
            <FieldMessage tone="good">Passwords match</FieldMessage>
          )}
        </TextField>
      </div>
    </ProfileDialog>
  );
}
