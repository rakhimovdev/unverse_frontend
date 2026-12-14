/**
 * Lesson schedule helpers for the homework form.
 *
 * Group lesson slots carry a weekday name ("Dushanba", "Seshanba", ...) and a
 * time string that may hold a range ("14:00 16:00" / "14:00-16:00"). These
 * helpers turn that into the values an <input type="date"|"time"> expects.
 */

// JS Date#getDay(): Sunday = 0 ... Saturday = 6
const WEEKDAY_INDEX = {
  dushanba: 1,
  seshanba: 2,
  chorshanba: 3,
  payshanba: 4,
  juma: 5,
  shanba: 6,
  yakshanba: 0,
};

const EMPTY_SCHEDULE = { lessonDate: "", lessonTime: "", dueDate: "", dueTime: "" };

const normalizeDay = (day) =>
  typeof day === "string" ? day.trim().toLowerCase().replace(/[^a-z]/g, "") : "";

const pad = (value) => String(value).padStart(2, "0");

export const toDateKey = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const shiftDateKey = (dateKey, days) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || ""));
  if (!match) return "";
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(date.getTime())) return "";
  date.setDate(date.getDate() + days);
  return toDateKey(date);
};

/** First HH:MM in the string, e.g. "14:00 16:00" -> { hours: 14, minutes: 0 }. */
export const parseLessonStartTime = (time) => {
  const match = /(\d{1,2})[:.](\d{2})/.exec(typeof time === "string" ? time : "");
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (hours > 23 || minutes > 59) return null;
  return { hours, minutes };
};

export const toTimeKey = ({ hours, minutes }) => `${pad(hours)}:${pad(minutes)}`;

/**
 * computeLessonSchedule("Dushanba", "14:00 16:00", fromDate)
 *   -> { lessonDate: "2026-12-14", lessonTime: "14:00",
 *        dueDate: "2026-12-21", dueTime: "14:00" }
 *
 * The lesson date is the nearest future occurrence of that weekday: today if
 * the lesson start has not passed yet, otherwise in a week. The due date is
 * one week after the lesson, at the same start time.
 */
export const computeLessonSchedule = (day, time, fromDate = new Date()) => {
  const weekday = WEEKDAY_INDEX[normalizeDay(day)];
  const start = parseLessonStartTime(time);
  if (weekday === undefined || !start) return { ...EMPTY_SCHEDULE };

  const now = fromDate instanceof Date && !Number.isNaN(fromDate.getTime()) ? fromDate : new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  let daysAhead = (weekday - today.getDay() + 7) % 7;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const startMinutes = start.hours * 60 + start.minutes;
  // A lesson that already started (or starts right now) moves to next week.
  if (daysAhead === 0 && startMinutes <= nowMinutes) daysAhead = 7;

  const lessonDate = new Date(today);
  lessonDate.setDate(lessonDate.getDate() + daysAhead);
  const dueDate = new Date(lessonDate);
  dueDate.setDate(dueDate.getDate() + 7);

  return {
    lessonDate: toDateKey(lessonDate),
    lessonTime: toTimeKey(start),
    dueDate: toDateKey(dueDate),
    dueTime: toTimeKey(start),
  };
};
