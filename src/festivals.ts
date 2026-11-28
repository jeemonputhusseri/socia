import { daysBetween } from './dates';

/**
 * Festival greetings, from the playbook: "your audience forwards these" (Diwali, Christmas,
 * New Year, Onam, Eid), plus Pongal and Holi for this mostly Indian audience.
 * Lunar festivals are marked approx: their dates can move by a day with the moon or the region,
 * so confirm them closer to the time. Add next year's dates here when they are announced.
 */
export interface Festival {
  date: string;
  name: string;
  greeting: string;
  /** A picture and feeling that fits the page. */
  idea: string;
  approx?: boolean;
}

export const FESTIVALS: Festival[] = [
  { date: '2026-12-25', name: 'Christmas', greeting: 'Merry Christmas', idea: 'soft fairy lights, a warm cup by the window, peace at home' },
  { date: '2027-01-01', name: 'New Year', greeting: 'Happy New Year', idea: 'the first sunrise of the year, a gentle fresh start, one hope' },
  { date: '2027-01-15', name: 'Pongal and Makar Sankranti', greeting: 'Happy Pongal and Makar Sankranti', idea: 'a harvest sunrise, kites in a morning sky, sweetness shared' },
  { date: '2027-03-10', name: 'Eid al-Fitr', greeting: 'Eid Mubarak', idea: 'a crescent moon fading at dawn, sweets shared, gratitude', approx: true },
  { date: '2027-03-22', name: 'Holi', greeting: 'Happy Holi', idea: 'soft colours and petals, joy shared with the people you love', approx: true },
  { date: '2027-09-12', name: 'Onam', greeting: 'Happy Onam', idea: 'a pookalam of flowers in morning light, a home together', approx: true },
  { date: '2027-10-29', name: 'Diwali', greeting: 'Happy Diwali', idea: 'diyas glowing at dawn, a home full of warm light', approx: true },
  { date: '2027-12-25', name: 'Christmas', greeting: 'Merry Christmas', idea: 'soft fairy lights, a warm cup by the window, peace at home' },
];

export function festivalOn(date: string): Festival | undefined {
  return FESTIVALS.find((f) => f.date === date);
}

/** The next festival within `days` days from today (today included). */
export function nextFestival(today: string, days = 21): (Festival & { inDays: number }) | undefined {
  const f = FESTIVALS.find((x) => {
    const d = daysBetween(today, x.date);
    return d >= 0 && d <= days;
  });
  return f ? { ...f, inDays: daysBetween(today, f.date) } : undefined;
}
