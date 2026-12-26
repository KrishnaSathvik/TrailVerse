'use strict';

// Recreation.gov still lists these, but nobody can use them: the park dropped the system, or the date is long past.
// Checked against each park's own site in December 2026.
const RETIRED_FACILITY_IDS = new Set([
  '10088426', // Arches timed entry (2022 to 2025)
  '10087086', // Glacier vehicle reservations (none in 2026 or 2027)
  '10088009', // Great Smoky Mountains vehicle reservations (2021 trial)
  '10101917', // Mount Rainier timed entry (2024 and 2025)
  '10089633', // Yellowstone, Slough Creek day-use tickets (summer 2022)
  '10086745', // Yosemite ticketed entry
  '300016', // Zion shuttle tickets (2020)
  '10112471', // Yosemite, Mariposa Grove parking for tour buses
  '10090873', // Mammoth Cave concert
  '10089075', '10089076', '10089077', // Wind Cave tours for the 2022 fee-free days
]);

module.exports = { RETIRED_FACILITY_IDS };
