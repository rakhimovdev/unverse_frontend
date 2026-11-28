import { getHomeworkSectionState, hasPersistedHomework } from "./homeworkSectionState";

const makeAssignment = (id, status, score = null) => ({
  id,
  studentResults: [{
    studentId: "student-1",
    sections: {
      reading: {
        assigned: true,
        attempts: status ? [{ id: `${id}-attempt`, status, score }] : [],
      },
    },
  }],
});

test("unassigned sections display as unassigned", () => {
  expect(getHomeworkSectionState({ id: "homework-1", studentResults: [] }, "student-1", "reading").status)
    .toBe("unassigned");
});

test("assigned sections without submissions display as not started", () => {
  expect(getHomeworkSectionState(makeAssignment("homework-1", null), "student-1", "reading").status)
    .toBe("not_started");
});

test("in-progress and writing-evaluation states are preserved", () => {
  expect(getHomeworkSectionState(makeAssignment("homework-1", "in_progress"), "student-1", "reading").status)
    .toBe("in_progress");
  const writingAssignment = {
    id: "homework-1",
    studentResults: [{
      studentId: "student-1",
      sections: {
        writing: { assigned: true, attempts: [{ id: "attempt", status: "evaluating" }] },
      },
    }],
  };
  expect(getHomeworkSectionState(writingAssignment, "student-1", "writing").status)
    .toBe("evaluating");
});

test("lesson switching selects the newly requested assignment rather than stale results", () => {
  const tuesday = makeAssignment("homework-tuesday", "completed", 5);
  const thursday = makeAssignment("homework-thursday", "completed", 8);

  expect(getHomeworkSectionState(tuesday, "student-1", "reading").latestAttempt.score).toBe(5);
  expect(getHomeworkSectionState(thursday, "student-1", "reading").latestAttempt.score).toBe(8);
});

test("homework indicator depends on persisted assignments for that lesson only", () => {
  const now = new Date(2026, 9, 16);
  expect(hasPersistedHomework({
    homework: [{ id: "homework-tuesday", lessonDate: "2026-10-13" }],
  }, now)).toBe(true);
  expect(hasPersistedHomework({ homework: [] })).toBe(false);
});

test("weekly status ignores previous and future week assignments without deleting them", () => {
  const now = new Date(2026, 9, 16);
  const lesson = {
    homework: [
      { id: "old-homework", lessonDate: "2026-10-06" },
      { id: "next-week-homework", lessonDate: "2026-10-20" },
    ],
  };

  expect(hasPersistedHomework(lesson, now)).toBe(false);
  expect(lesson.homework).toHaveLength(2);
  expect(lesson.homework.map(({ id }) => id)).toEqual(["old-homework", "next-week-homework"]);
});

test("week range begins Monday and includes Sunday", () => {
  const now = new Date(2026, 9, 18);
  expect(hasPersistedHomework({
    homework: [{ id: "sunday-homework", lessonDate: "2026-10-18" }],
  }, now)).toBe(true);
  expect(hasPersistedHomework({
    homework: [{ id: "next-monday-homework", lessonDate: "2026-10-19" }],
  }, now)).toBe(false);
});
