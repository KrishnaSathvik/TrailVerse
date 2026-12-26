import React from 'react';
import Spinner from '../common/Spinner';

const ProfileStats = ({ stats }) => (
  <dl className="profile-stats">
    {stats.map((stat) => (
      <div key={stat.label}>
        <dt>{stat.icon && <stat.icon className="h-4 w-4" style={{ color: stat.iconColor }} aria-hidden="true" />}{stat.label}</dt>
        <dd>{stat.loading ? <Spinner size={20} /> : stat.value}</dd>
      </div>
    ))}
  </dl>
);

export default ProfileStats;
