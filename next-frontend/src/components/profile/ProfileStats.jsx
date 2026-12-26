import React from 'react';
import Spinner from '../common/Spinner';

const ProfileStats = ({ stats }) => (
  <dl className="profile-stats">
    {stats.map((stat) => (
      <div key={stat.label}>
        <dt>{stat.label}</dt>
        <dd>{stat.loading ? <Spinner size={20} /> : stat.value}</dd>
      </div>
    ))}
  </dl>
);

export default ProfileStats;
