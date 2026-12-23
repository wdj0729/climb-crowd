import { isWeekend } from './time';

/**
 * Korean public holidays, substitute days included. Add the next year's dates once they are announced;
 * a year that is missing here simply falls back to weekends only.
 */
const HOLIDAYS = new Set([
  '2026-12-25',
  '2027-01-01',
  '2027-02-06', '2027-02-07', '2027-02-08', '2027-02-09', // 설날 + 대체
  '2027-03-01',
  '2027-05-01', '2027-05-03', // 노동절 + 대체
  '2027-05-05',
  '2027-05-13', // 부처님오신날
  '2027-06-06',
  '2027-07-17', '2027-07-19', // 제헌절 + 대체
  '2027-08-15', '2027-08-16', // 광복절 + 대체
  '2027-09-14', '2027-09-15', '2027-09-16', // 추석
  '2027-10-03', '2027-10-04', // 개천절 + 대체
  '2027-10-09', '2027-10-11', // 한글날 + 대체
  '2027-12-25', '2027-12-27', // 성탄절 + 대체
]);

export function isHoliday(dateKey: string): boolean {
  return HOLIDAYS.has(dateKey);
}

/** Weekends and public holidays: days when people climb in the daytime. */
export function isDayOff(dateKey: string): boolean {
  return isWeekend(dateKey) || isHoliday(dateKey);
}
