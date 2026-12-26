import React from 'react';
import { Ticket } from '@components/icons';
import ExpandableDescription from '@/components/discover/ExpandableDescription';
import { htmlToPlainText } from '@/utils/htmlUtils';
import ParkTabSpinner from './ParkTabSpinner';
import { ParkItem, TabHeading, iconFact } from './ParkTabParts';

export default function ParkPermitsTab({ permits = [], loading = false }) {
  const count = permits?.length || 0;

  return (
    <div>
      <TabHeading count={count}>Permits & Reservations</TabHeading>

      {loading ? (
        <ParkTabSpinner />
      ) : count > 0 ? (
        <div className="park-rows">
          {permits.map((permit) => (
            <ParkItem
              key={permit.id}
              title={permit.name}
              facts={[iconFact(Ticket, '--icon-nature', permit.type), permit.facilityName !== permit.name && permit.facilityName]}
              action={permit.reservationUrl ? { href: permit.reservationUrl, label: 'Reserve' } : null}
            >
              {permit.description && (
                <ExpandableDescription
                  text={htmlToPlainText(permit.description)}
                  collapsedChars={280}
                  className="park-item__text whitespace-pre-line"
                />
              )}
            </ParkItem>
          ))}
        </div>
      ) : (
        <p className="park-text">No permit information available for this park.</p>
      )}
    </div>
  );
}
