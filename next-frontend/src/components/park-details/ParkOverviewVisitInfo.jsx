import React from 'react';
import { ChevronDown } from '@components/icons';
import {
  buildStandardHoursRows,
  formatParkFeeCost,
  plainDescription,
  shouldShowOperatingHoursLocationName,
  sortEntranceFeesForDisplay,
  visitorEntranceFees,
} from '@/utils/parkVisitInfoUtils';

function HoursList({ standardHours }) {
  const rows = buildStandardHoursRows(standardHours);
  if (rows.length === 0) return null;

  return (
    <dl className="park-rows park-rows--tight mt-4 max-w-xl">
      {rows.map((row) => (
        <div key={row.day} className="flex items-baseline justify-between gap-4 text-base">
          <dt style={{ color: 'var(--text-tertiary)' }}>{row.label}</dt>
          <dd
            className="text-right font-medium"
            style={{ color: row.value === 'Closed' ? 'var(--text-tertiary)' : 'var(--text-primary)' }}
          >
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Fee or pass: name and price in a row, the conditions underneath when opened. */
function FeeRow({ title, cost, description, open }) {
  const price = formatParkFeeCost(cost);
  const name = (
    <>
      <span>{title}</span>
      <span className="shrink-0 tabular-nums">{price || '—'}</span>
    </>
  );

  if (!description) return <div className="park-fold">{name}</div>;

  return (
    <details open={open}>
      <summary className="park-fold">
        {name}
        <ChevronDown aria-hidden />
      </summary>
      <p className="park-fold__body">{description}</p>
    </details>
  );
}

function FeeList({ id, title, items }) {
  if (items.length === 0) return null;
  return (
    <div id={id} className="park-block">
      <h3 className="park-sub">{title}</h3>
      {items.map((item, index) => (
        <FeeRow
          key={`${item.title}-${index}`}
          title={item.title}
          cost={item.cost}
          description={plainDescription(item.description)}
          open={index === 0}
        />
      ))}
    </div>
  );
}

export default function ParkOverviewVisitInfo({ park }) {
  const operatingHours = park?.operatingHours || [];

  return (
    <>
      <FeeList
        id="entrance-fees"
        title="Entrance Fees"
        items={sortEntranceFeesForDisplay(visitorEntranceFees(park?.entranceFees))}
      />

      {operatingHours.length > 0 && (
        <div id="operating-hours" className="park-block">
          <h3 className="park-sub">Operating Hours</h3>
          <div className="park-rows">
            {operatingHours.map((hours, index) => {
              const description = plainDescription(hours.description);
              return (
                <div key={`${hours.name}-${index}`}>
                  {shouldShowOperatingHoursLocationName(hours.name, park?.fullName) ? (
                    <p className="mb-2 font-medium" style={{ color: 'var(--text-primary)' }}>{hours.name}</p>
                  ) : null}
                  {description ? <p className="park-text">{description}</p> : null}
                  <HoursList standardHours={hours.standardHours} />
                </div>
              );
            })}
          </div>
        </div>
      )}

      <FeeList id="entrance-passes" title="Entrance Passes" items={park?.entrancePasses || []} />
    </>
  );
}
