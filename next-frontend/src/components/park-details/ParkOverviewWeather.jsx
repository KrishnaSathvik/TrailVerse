import React from 'react';
import { Cloud, Snowflake, Sun, Sunrise, Wind } from '@components/icons';
import { parseParkWeatherInfo } from '@/utils/parkWeatherInfoUtils';

const SEASON_ICONS = {
  spring: [Sunrise, 'var(--icon-event)'],
  summer: [Sun, 'var(--icon-warning)'],
  fall: [Wind, 'var(--icon-discovery)'],
  winter: [Snowflake, 'var(--icon-water)'],
};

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
            {seasons.map((season) => {
              const [Icon, color] = SEASON_ICONS[season.key] || [Cloud, 'var(--icon-water)'];
              return (
                <div key={season.key} className="flex gap-4 text-base leading-relaxed">
                  <dt
                    className="flex w-24 shrink-0 items-start gap-2 font-medium"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <Icon size={18} className="mt-1" style={{ color }} aria-hidden="true" />
                    {season.label}
                  </dt>
                  <dd className="min-w-0 flex-1">{season.summary}</dd>
                </div>
              );
            })}
          </dl>
          {footer ? <p className="park-text mt-5">{footer}</p> : null}
        </>
      )}
    </div>
  );
}
