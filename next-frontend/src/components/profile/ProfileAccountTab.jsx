import { useId } from 'react';
import Button from '@components/common/Button';
import { TextField } from '@components/auth/AuthFields';
import ProfilePanel from './ProfilePanel';

export default function ProfileAccountTab({ profileData, isEditing, onChange, onEdit, onCancel, onSave }) {
  const bioId = useId();
  const field = (name) => ({
    value: profileData[name],
    onChange: (event) => onChange(name, event.target.value),
    disabled: !isEditing,
  });

  return (
    <ProfilePanel
      tab="account"
      title="Profile Information"
      description="Manage your personal information and preferences"
      actions={isEditing ? (
        <>
          <Button onClick={onCancel} variant="secondary" size="md">Cancel</Button>
          <Button onClick={onSave} variant="success" size="md">Save Changes</Button>
        </>
      ) : (
        <Button onClick={onEdit} variant="secondary" size="md">Edit Profile</Button>
      )}
    >
      <div className="profile-groups">
        <section>
          <h4>Personal Information</h4>
          <div className="profile-fields">
            <TextField {...field('firstName')} label="First Name" placeholder="Enter your first name" />
            <TextField {...field('lastName')} label="Last Name" placeholder="Enter your last name" />
          </div>
        </section>
        <section>
          <h4>Contact Information</h4>
          <div className="profile-fields">
            <TextField {...field('email')} label="Email Address" type="email" />
            <TextField {...field('phone')} label="Phone Number" type="tel" placeholder="Enter your phone number" />
            <TextField {...field('location')} label="Location" placeholder="Enter your location (e.g., New York, NY)" />
          </div>
        </section>
        <section>
          <h4>Additional Information</h4>
          <div className="profile-fields">
            <TextField {...field('website')} label="Website" type="url" placeholder="Enter your website URL" />
            <div className="col-span-full">
              <label htmlFor={bioId} className="acct-field__label">Bio</label>
              <textarea
                {...field('bio')}
                id={bioId}
                rows={5}
                placeholder="Tell us about yourself and your love for national parks..."
                className="acct-field resize-none"
              />
            </div>
          </div>
        </section>
      </div>
    </ProfilePanel>
  );
}
