import React from 'react';
import { AlertTriangle, ExternalLink, Info } from '@components/icons';
import { alertTone } from './alertTone';
import { TabHeading } from './ParkTabParts';

export default function ParkAlertsTab({ alerts = [] }) {
  const count = alerts?.length || 0;

  return (
    <div>
      <TabHeading count={count}>Alerts</TabHeading>

      {count > 0 ? (
        <div className="park-alerts-list">
          {alerts.map((alert, index) => {
            const tone = alertTone(alert.category);
            const ToneIcon = tone === 'info' ? Info : AlertTriangle;

            return (
              <div key={alert.id || `${alert.title}-${index}`} className="park-alert" data-tone={tone}>
                <ToneIcon aria-hidden />
                <div className="min-w-0">
                  <h3 className="tv-h3">{alert.title}</h3>
                  {alert.category && <p className="park-alert__kind mt-1">{alert.category}</p>}
                  {alert.description && <p className="park-item__text">{alert.description}</p>}
                  {alert.url && (
                    <a href={alert.url} target="_blank" rel="noopener noreferrer" className="tv-more mt-1">
                      NPS details
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="park-text">No current alerts or closures for this park.</p>
      )}
    </div>
  );
}
