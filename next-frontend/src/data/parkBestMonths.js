/**
 * TrailVerse's own list of best months, park by park. Same list as
 * getParkSpecificOptimalMonths in server/src/services/enhancedParkService.js, kept in step by
 * src/lib/__tests__/compareFacts.test.js. The API also fills in months from latitude for parks
 * that aren't listed and doesn't mark them, so Compare reads the list itself.
 */
const SPRING_AND_FALL = ['March', 'April', 'May', 'September', 'October', 'November'];
const SHOULDER = ['April', 'May', 'September', 'October'];
const SUMMER = ['June', 'July', 'August', 'September'];
const LATE_SPRING_TO_FALL = ['May', 'June', 'July', 'August', 'September', 'October'];
const DRY_SEASON = ['December', 'January', 'February', 'March', 'April'];
const SIERRA = ['April', 'May', 'June', 'September', 'October'];

export const PARK_BEST_MONTHS = {
  arch: SPRING_AND_FALL,
  jotr: SPRING_AND_FALL,
  deva: SPRING_AND_FALL,
  sagu: SPRING_AND_FALL,
  grca: SHOULDER,
  glac: SUMMER,
  dena: SUMMER,
  wrst: SUMMER,
  ever: DRY_SEASON,
  bisc: DRY_SEASON,
  drto: DRY_SEASON,
  viis: DRY_SEASON,
  romo: LATE_SPRING_TO_FALL,
  crla: LATE_SPRING_TO_FALL,
  yell: SHOULDER,
  grte: SHOULDER,
  zion: SPRING_AND_FALL,
  brca: SPRING_AND_FALL,
  acad: LATE_SPRING_TO_FALL,
  olym: LATE_SPRING_TO_FALL,
  yose: SIERRA,
  // The server list files Sequoia under "sequ"; the NPS code for the park is "seki".
  seki: SIERRA,
  pinn: SPRING_AND_FALL,
  cany: SPRING_AND_FALL,
  meve: SPRING_AND_FALL,
  chcu: SPRING_AND_FALL,
};
