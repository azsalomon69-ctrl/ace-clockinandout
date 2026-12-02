const wakeUrl = 'https://ace-clockinandout.onrender.com/v1/auth/config';

const weekdays = [1, 2, 3, 4, 5];
const overnightShiftDays = [2, 3, 4, 5, 6];
const weekend = [0, 6];

// Recurring half-hour activity buckets observed on at least two dates in the
// production 30-day report reviewed 2026-12-02. Values are Manila minutes.
// Start 20 minutes before each bucket and cover the complete half hour.
const activityBuckets = [
  // Sunday
  [0, 330, 360, 690, 780, 1230, 1260, 1350],
  // Monday
  [0, 270, 300, 330, 360, 690, 780, 810, 840, 870, 900, 960, 990, 1080, 1110, 1140, 1200, 1230, 1260, 1290, 1350, 1380],
  // Tuesday
  [0, 30, 120, 180, 270, 300, 420, 540, 690, 780, 810, 840, 870, 900, 990, 1020, 1080, 1110, 1170, 1230, 1260, 1290, 1350, 1380],
  // Wednesday
  [0, 30, 120, 180, 240, 270, 300, 420, 540, 690, 780, 810, 840, 870, 960, 990, 1080, 1110, 1200, 1230, 1260, 1290, 1320, 1350, 1380],
  // Thursday
  [0, 120, 270, 300, 420, 690, 750, 780, 840, 870, 960, 990, 1140, 1230, 1260],
  // Friday
  [0, 30, 120, 270, 300, 420, 510, 780, 870, 930, 960, 990, 1080, 1140, 1200, 1230, 1320, 1350, 1380],
  // Saturday
  [0, 30, 120, 300, 420, 780, 1230, 1260]
];

export function shouldWakeRender(scheduledTime) {
  // Manila stays at UTC+8. Shift the instant before checking its weekday.
  const manila = new Date(scheduledTime + 8 * 60 * 60 * 1000);
  const day = manila.getUTCDay();
  const time = manila.getUTCHours() * 100 + manila.getUTCMinutes();

  const minute = manila.getUTCHours() * 60 + manila.getUTCMinutes();
  const inActivityWindow = activityBuckets[day].some(start =>
    minute >= start - 20 && minute < start + 30);
  // Tomorrow's midnight bucket must wake today at 23:40, including Sunday rollover.
  const beforeTomorrow = activityBuckets[(day + 1) % 7].some(start =>
    minute >= 1440 + start - 20 && minute < 1440 + start + 30);

  // Daily 8 AM coverage requested in addition to observed activity.
  const morningWindow = minute >= 7 * 60 + 40 && minute < 8 * 60 + 30;

  // Retain the previous wake windows; the activity report only adds coverage.
  return morningWindow || inActivityWindow || beforeTomorrow || time >= 2330 || time <= 40
    || weekdays.includes(day) && ((time >= 1400 && time <= 1520) || (time >= 1550 && time <= 1710))
    || overnightShiftDays.includes(day) && ((time >= 130 && time <= 210) || (time >= 630 && time <= 710))
    || weekend.includes(day) && time >= 2020 && time <= 2110;
}

export default {
  async scheduled(controller) {
    if (!shouldWakeRender(controller.scheduledTime)) return;
    const details = { scheduledAt: new Date(controller.scheduledTime).toISOString() };
    try {
      const response = await fetch(wakeUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        redirect: 'manual',
        signal: AbortSignal.timeout(75_000)
      });
      await response.body?.cancel();
      console.log('Render wake request completed', {
        ...details,
        status: response.status,
        renderRouting: response.headers.get('x-render-routing')
      });
    } catch (error) {
      console.warn('Render wake request did not return a response', {
        ...details, error: error.message
      });
    }
  }
};
