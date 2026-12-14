import { computeLessonSchedule, parseLessonStartTime, shiftDateKey } from "./lessonSchedule";

// 2026-12-14 is a Monday (Dushanba).
const mondayMorning = new Date(2026, 11, 14, 9, 0);
const mondayAfternoon = new Date(2026, 11, 14, 15, 30);

test("uses today's date when the lesson start has not passed yet", () => {
  expect(computeLessonSchedule("Dushanba", "14:00 16:00", mondayMorning)).toEqual({
    lessonDate: "2026-12-14",
    lessonTime: "14:00",
    dueDate: "2026-12-21",
    dueTime: "14:00",
  });
});

test("moves to next week when today's lesson time has already passed", () => {
  expect(computeLessonSchedule("Dushanba", "14:00 16:00", mondayAfternoon)).toEqual({
    lessonDate: "2026-12-21",
    lessonTime: "14:00",
    dueDate: "2026-12-28",
    dueTime: "14:00",
  });
});

test("finds the next occurrence of a different weekday", () => {
  expect(computeLessonSchedule("Seshanba", "09:00-11:00", mondayMorning).lessonDate).toBe("2026-12-15");
  expect(computeLessonSchedule("Yakshanba", "10:00", mondayMorning).lessonDate).toBe("2026-12-20");
  expect(computeLessonSchedule("  payshanba ", "10:00", mondayMorning).lessonDate).toBe("2026-12-17");
});

test("accepts time ranges with a space or a dash and keeps only the start", () => {
  expect(parseLessonStartTime("14:00 16:00")).toEqual({ hours: 14, minutes: 0 });
  expect(parseLessonStartTime("14:00-16:00")).toEqual({ hours: 14, minutes: 0 });
  expect(computeLessonSchedule("Dushanba", "14:00 16:00", mondayMorning).lessonTime).toBe("14:00");
  expect(computeLessonSchedule("Dushanba", "14:00-16:00", mondayMorning).lessonTime).toBe("14:00");
});

test("due date is exactly one week after the lesson at the same time", () => {
  const schedule = computeLessonSchedule("Seshanba", "09:30-11:00", mondayAfternoon);
  expect(schedule.lessonDate).toBe("2026-12-15");
  expect(schedule.dueDate).toBe("2026-12-22");
  expect(schedule.dueTime).toBe(schedule.lessonTime);
  expect(shiftDateKey(schedule.lessonDate, 7)).toBe(schedule.dueDate);
});

test("returns empty values for an unknown weekday or a missing time", () => {
  expect(computeLessonSchedule("Dushanba", "", mondayMorning)).toEqual({
    lessonDate: "",
    lessonTime: "",
    dueDate: "",
    dueTime: "",
  });
  expect(computeLessonSchedule("Noma'lum kun", "14:00", mondayMorning).lessonDate).toBe("");
});
