import { filterNationalParks } from '@/lib/nationalParks';

/**
 * Second listings for a record that holds two national parks, so both names
 * can be found in an A to Z list. Both pick the same record and the same plan.
 */
const SECOND_LISTINGS = { seki: 'Kings Canyon & Sequoia National Parks' };

/** Every national park as A to Z choices for a park list: 65 choices for 64 records. */
export function nationalParkOptions(parks) {
  return filterNationalParks(parks)
    .flatMap(({ parkCode, fullName }) => {
      const second = SECOND_LISTINGS[parkCode];
      return [
        { value: parkCode, parkCode, name: fullName },
        ...(second ? [{ value: `${parkCode}-second`, parkCode, name: second }] : []),
      ];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
