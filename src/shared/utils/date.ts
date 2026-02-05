import type { DayOfWeek } from '../types';

const DAYS_OF_WEEK: DayOfWeek[] = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export function getDayOfWeek(date: Date): DayOfWeek {
  return DAYS_OF_WEEK[date.getUTCDay()];
}

export function convertTo24Hour(time12h: string): string {
  const [time, modifier] = time12h.split(' ');
  let [hours, minutes] = time.split(':');

  if (hours === '12') {
    hours = '00';
  }

  if (modifier === 'PM') {
    hours = (parseInt(hours, 10) + 12).toString();
  }

  return `${hours.padStart(2, '0')}:${minutes}`;
}

export function getISOWeek(date: Date): number {
  const currentDate = new Date(date.getTime());
  currentDate.setHours(0, 0, 0, 0);
  currentDate.setDate(
    currentDate.getDate() + 3 - ((currentDate.getDay() + 6) % 7)
  );
  const week1 = new Date(currentDate.getFullYear(), 0, 4);
  return (
    1 +
    Math.round(
      ((currentDate.getTime() - week1.getTime()) / 86400000 -
        3 +
        ((week1.getDay() + 6) % 7)) /
        7
    )
  );
}

export function getLast7Weeks(date: Date): string[] {
  const currentWeek = getISOWeek(date);
  const last7WeeksRange = Array.from(
    { length: 7 },
    (_, index) => currentWeek - index
  )
    .reverse()
    .filter((week) => week > 0);

  return last7WeeksRange.map((week) => `Week ${week}`);
}

export function getLast12Months(): string[] {
  const twelveMonthsAgo = new Date();
  twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - 11);

  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];

  const last12Months: string[] = [];
  for (let i = 0; i < 12; i++) {
    const monthDate = new Date(
      twelveMonthsAgo.getFullYear(),
      twelveMonthsAgo.getMonth() + i,
      1
    );
    const month = months[monthDate.getMonth()];
    const year = monthDate.getFullYear().toString().slice(-2);
    last12Months.push(`${month} ${year}`);
  }

  return last12Months;
}

export const monthToNumber: Record<string, string> = {
  Jan: '1',
  Feb: '2',
  Mar: '3',
  Apr: '4',
  May: '5',
  Jun: '6',
  Jul: '7',
  Aug: '8',
  Sep: '9',
  Oct: '10',
  Nov: '11',
  Dec: '12',
};

export function getTimeslot(hour: number): 'morning' | 'afternoon' | 'evening' {
  if (hour < 12) return 'morning';
  if (hour < 18) return 'afternoon';
  return 'evening';
}
