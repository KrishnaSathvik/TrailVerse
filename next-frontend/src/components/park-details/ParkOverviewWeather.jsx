import React from 'react';
import { parseParkWeatherInfo } from '@/utils/parkWeatherInfoUtils';

export default function ParkOverviewWeather({ weatherInfo }) {
  if (!weatherInfo) return null;

  const { intro, seasons, footer, useStructured } = parseParkWeatherInfo(weatherInfo);
  if (!intro && seasons.length === 0 && !footer) return null;

  return (
    <div className="park-block">
      <h3 className="park-sub">Weather Information</h3>
      {intro ? <p className="park-text">{intro}</p> : null}
      {useStructured && (
        <>
          <dl className="park-rows park-rows--tight mt-5">
            {seasons.map((season) => (
              <div key={season.key} className="flex gap-4 text-base leading-relaxed">
                <dt className="w-20 shrink-0 font-medium" style={{ color: 'var(--text-primary)' }}>
                  {season.label}
                </dt>
                <dd className="min-w-0 flex-1">{season.summary}</dd>
              </div>
            ))}
          </dl>
          {footer ? <p className="park-text mt-5">{footer}</p> : null}
        </>
      )}
    </div>
  );
}
