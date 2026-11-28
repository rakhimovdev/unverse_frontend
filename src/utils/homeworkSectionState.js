export const getHomeworkSectionState = (assignment, studentId, section) => {
  if (!assignment) return { status: "unassigned", attempts: [] };

  const studentResult = assignment.studentResults?.find(
    (item) => item.studentId === studentId
  );
  const sectionResult = studentResult?.sections?.[section];
  if (!sectionResult?.assigned) return { status: "unassigned", attempts: [] };

  const attempts = sectionResult.attempts || [];
  if (!attempts.length) return { status: "not_started", attempts };

  const latestAttempt = attempts[0];
  if (latestAttempt.status === "evaluating") return { status: "evaluating", attempts, latestAttempt };
  if (latestAttempt.status === "in_progress") return { status: "in_progress", attempts, latestAttempt };
  return { status: "completed", attempts, latestAttempt };
};

const dateKey = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export const getCurrentWeekRange = (now = new Date()) => {
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const sunday = new Date(monday);
  sunday.setDate(sunday.getDate() + 6);

  return { start: dateKey(monday), end: dateKey(sunday) };
};

export const hasPersistedHomework = (lesson, now = new Date()) => {
  const { start, end } = getCurrentWeekRange(now);
  return Boolean(
    lesson?.homework?.some(
      (assignment) =>
        typeof assignment.lessonDate === "string" &&
        assignment.lessonDate >= start &&
        assignment.lessonDate <= end
    )
  );
};
