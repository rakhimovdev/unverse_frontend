import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import axios from "../../Api/Axios";
import { getHomeworkSectionState, hasPersistedHomework } from "../../utils/homeworkSectionState";

const homeworkStatusStyle = (given) => ({
  background: given ? "var(--u-success-bg)" : "var(--u-danger-bg)",
  color: given ? "var(--u-success)" : "var(--u-danger)",
});

const scoreText = (value) => {
  if (value === null || value === undefined || value === "") return "—";
  return Number(value).toFixed(1).replace(/\.0$/, "");
};

const durationText = (seconds) => {
  if (!Number.isFinite(Number(seconds)) || Number(seconds) <= 0) return "";
  const totalSeconds = Math.floor(Number(seconds));
  const minutes = Math.floor(totalSeconds / 60);
  const remainingSeconds = totalSeconds % 60;
  return minutes ? `${minutes}m ${remainingSeconds}s` : `${remainingSeconds}s`;
};

const lessonDayOrder = ["Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba", "Yakshanba"];

const mergeUniqueById = (items = []) => {
  const seen = new Map();

  items.forEach((item) => {
    if (!item) return;
    const id = item.id || item._id;
    if (!id) return;
    const key = String(id);
    if (!seen.has(key)) {
      seen.set(key, item);
    }
  });

  return Array.from(seen.values());
};

export default function TeacherGroupsPage() {
  const { groupId, lessonDay } = useParams();
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expandedAttempts, setExpandedAttempts] = useState({});
  const [statusDate, setStatusDate] = useState(() => new Date());

  useEffect(() => {
    const now = new Date();
    const nextMonday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const daysUntilMonday = (8 - now.getDay()) % 7 || 7;
    nextMonday.setDate(nextMonday.getDate() + daysUntilMonday);

    const timer = window.setTimeout(
      () => setStatusDate(new Date()),
      nextMonday.getTime() - now.getTime()
    );
    return () => window.clearTimeout(timer);
  }, [statusDate]);

  const deleteHomework = async (assignment) => {
    if (!window.confirm(`"${assignment.title}" homeworkni o'chirmoqchimisiz?`)) return;

    try {
      await axios.delete(`/teacher/homework/${encodeURIComponent(assignment.id)}`);
      setGroups((previousGroups) =>
        previousGroups.map((group) => ({
          ...group,
          homework: (group.homework || []).filter((item) => item.id !== assignment.id),
        }))
      );
      setError("");
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Homeworkni o'chirib bo'lmadi.");
    }
  };

  useEffect(() => {
    const fetchGroups = async () => {
      try {
        setLoading(true);
        const response = await axios.get("/teacher/groups");
        setGroups(response.data || []);
      } catch (err) {
        setError(err.response?.data?.message || "Guruhlar yuklanmadi.");
      } finally {
        setLoading(false);
      }
    };

    fetchGroups();
  }, []);

  const groupedGroups = useMemo(() => {
    const grouped = new Map();

    groups.forEach((group) => {
      const time = group.time || "";
      const key = String(time || group.id || "unknown");
      const existing = grouped.get(key) || {
        id: key,
        time,
        days: [],
        lessonSlots: [],
        students: [],
        homework: [],
        name: "",
        lessonSchedule: "",
        studentCount: 0,
      };

      if (group.day) {
        existing.days = [...new Set([...existing.days, group.day])];
      }

      existing.students = mergeUniqueById([...existing.students, ...(group.students || [])]);
      existing.homework = mergeUniqueById([...existing.homework, ...(group.homework || [])]);
      existing.lessonSlots.push(group);
      existing.studentCount = existing.students.length;
      existing.lessonSchedule = `${existing.days.join(" / ")}${time ? ` - ${time}` : ""}`;
      existing.name = `${existing.days.join(" / ")}${time ? ` - ${time}` : ""}`;

      grouped.set(key, existing);
    });

    return Array.from(grouped.values()).map((group) => {
      group.lessonSlots.sort((first, second) => lessonDayOrder.indexOf(first.day) - lessonDayOrder.indexOf(second.day));
      group.days = group.lessonSlots.map((slot) => slot.day);
      group.lessonSchedule = `${group.days.join(" / ")}${group.time ? ` - ${group.time}` : ""}`;
      group.name = group.lessonSchedule;
      return group;
    });
  }, [groups]);

  const selectedGroup = groupedGroups.find((group) => group.id === groupId);
  const selectedLesson = selectedGroup?.lessonSlots.find((slot) => slot.day === lessonDay);

  const renderResultCell = (student, assignment, section) => {
    if (!assignment) return "Tayinlanmagan";

    const sectionState = getHomeworkSectionState(assignment, student.id, section);
    const { attempts, latestAttempt } = sectionState;
    if (sectionState.status === "unassigned") return "Tayinlanmagan";
    if (sectionState.status === "not_started") return "Ishlanmagan · 0 urinish";

    const historyKey = `${assignment.id}:${student.id}:${section}`;
    const isHistoryOpen = Boolean(expandedAttempts[historyKey]);
    const sectionLabels = { reading: "Reading", listening: "Listening", writing: "Writing" };
    const statusText = {
      in_progress: "Jarayonda",
      evaluating: "Tekshirilmoqda",
    };

    return (
      <div style={{ display: "grid", justifyItems: "center", gap: 4 }}>
        <span>
          {statusText[sectionState.status] || scoreText(latestAttempt.score)}
          {sectionState.status === "completed" && durationText(latestAttempt.timeSpent) && (
            <span style={{ color: "var(--u-muted)", marginLeft: 6 }}>
              ({durationText(latestAttempt.timeSpent)})
            </span>
          )}
        </span>
        <button
          type="button"
          onClick={() => setExpandedAttempts((previous) => ({
            ...previous,
            [historyKey]: !previous[historyKey],
          }))}
          style={{ background: "none", border: 0, color: "var(--u-action-bg)", cursor: "pointer", padding: 2 }}
          aria-expanded={isHistoryOpen}
          aria-label={`View ${sectionLabels[section]} attempt history for ${student.fullname || student.username || student.email}`}
        >
          {attempts.length} urinish · {isHistoryOpen ? "Yopish" : "Tarix"}
        </button>
        {isHistoryOpen && (
          <ul style={{ margin: 0, paddingLeft: 16, textAlign: "left", color: "var(--u-muted)", fontSize: 12 }}>
            {attempts.map((attempt, index) => (
              <li key={attempt.id || `${historyKey}-${index}`}>
                {attempt.status === "evaluating"
                  ? "Tekshirilmoqda"
                  : attempt.status === "in_progress"
                    ? "Jarayonda"
                    : scoreText(attempt.score)}
                {attempt.status === "completed" && durationText(attempt.timeSpent)
                  ? ` (${durationText(attempt.timeSpent)})`
                  : ""}
                {attempt.completedAt
                  ? ` · ${new Date(attempt.completedAt).toLocaleString()}`
                  : ""}
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  };

  const renderResultsTable = (group, assignment = null) => (
    <div style={{ marginTop: 20 }}>
      <h3 style={{ margin: "0 0 12px" }}>
        {assignment ? `Talabalar natijalari — ${assignment.title}` : "Talabalar natijalari"}
      </h3>
      {group.students?.length ? (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", border: "1px solid var(--u-border)", borderRadius: 12, overflow: "hidden", background: "var(--u-card-bg)", color: "var(--u-ink)" }}>
            <thead>
              <tr style={{ background: "var(--u-tint)", color: "var(--u-ink)" }}>
                <th style={{ textAlign: "left", padding: "10px 12px", borderBottom: "1px solid var(--u-border)" }}>Talaba</th>
                <th style={{ textAlign: "center", padding: "10px 12px", borderBottom: "1px solid var(--u-border)" }}>Reading</th>
                <th style={{ textAlign: "center", padding: "10px 12px", borderBottom: "1px solid var(--u-border)" }}>Listening</th>
                <th style={{ textAlign: "center", padding: "10px 12px", borderBottom: "1px solid var(--u-border)" }}>Writing</th>
              </tr>
            </thead>
            <tbody>
              {group.students.map((student) => (
                <tr key={student.id}>
                  <td style={{ padding: "10px 12px", borderBottom: "1px solid var(--u-border)", color: "var(--u-ink)" }}>
                    {student.fullname || student.username || student.email || "Talaba"}
                  </td>
                  {["reading", "listening", "writing"].map((section) => (
                    <td key={section} style={{ padding: "10px 12px", textAlign: "center", borderBottom: "1px solid var(--u-border)", color: "var(--u-ink)" }}>
                      {renderResultCell(student, assignment, section)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p style={{ margin: 0 }}>Bu guruhda talabalar yo‘q.</p>
      )}
    </div>
  );

  const renderGroupDetails = (group) => (
    <>
      <div style={{ marginTop: 16, display: "flex", flexWrap: "wrap", gap: 8 }}>
        {group.students?.slice(0, 10).map((student) => (
          <span key={student.id} style={{ background: "var(--u-tint)", color: "var(--u-ink)", borderRadius: 999, padding: "6px 10px", fontSize: 12 }}>
            {student.fullname || student.username || student.email}
          </span>
        ))}
      </div>

      <div style={{ marginTop: 18 }}>
        <strong>Homework:</strong>
        {group.homework?.length ? (
          <div style={{ display: "grid", gap: 16, marginTop: 10 }}>
            {group.homework.map((assignment) => (
              <section key={assignment.id} style={{ border: "1px solid var(--u-border)", borderRadius: 12, padding: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                  <strong>{assignment.title} — {assignment.lessonDate || "sanasi yo'q"} {assignment.lessonTime ? `(${assignment.lessonTime})` : ""}</strong>
                  <div style={{ display: "flex", gap: 8 }}>
                    <Link
                      to="/selectt"
                      state={{
                        homeworkEditor: {
                          assignment,
                          groupId: group.id,
                          groupName: group.name,
                          lessonDay: group.day,
                          lessonTime: group.time,
                          returnPath: `/guruhlar/${encodeURIComponent(groupId)}/${encodeURIComponent(lessonDay)}`,
                        },
                      }}
                      style={{
                        color: "var(--u-action-bg)",
                        fontWeight: 700,
                        textDecoration: "none",
                      }}
                    >
                      Tahrirlash
                    </Link>
                    <button
                      type="button"
                      onClick={() => deleteHomework(assignment)}
                      style={{
                        color: "var(--u-danger)",
                        background: "none",
                        border: 0,
                        cursor: "pointer",
                        font: "inherit",
                        fontWeight: 700,
                      }}
                    >
                      O'chirish
                    </button>
                  </div>
                  <span style={{ ...homeworkStatusStyle(true), borderRadius: 999, padding: "6px 10px", fontSize: 12, fontWeight: 700 }}>
                    ✓ Vazifa berilgan
                  </span>
                </div>
                {assignment.instructions && <p>{assignment.instructions}</p>}
                {assignment.extraInfo && <p style={{ whiteSpace: "pre-wrap" }}>{assignment.extraInfo}</p>}
                {renderResultsTable(group, assignment)}
              </section>
            ))}
          </div>
        ) : (
          <>
            <p style={{ margin: "8px 0 0", ...homeworkStatusStyle(false) }}>Vazifa berilmagan</p>
            {renderResultsTable(group)}
          </>
        )}
      </div>
    </>
  );

  return (
    <div style={{ maxWidth: 1200, margin: "32px auto", padding: "0 20px", color: "var(--u-ink)" }}>
      {groupId && (
        <Link
          to={lessonDay ? `/guruhlar/${encodeURIComponent(groupId)}` : "/guruhlar"}
          style={{ display: "inline-block", marginBottom: 16, color: "var(--u-ink)" }}
        >
          ← {lessonDay ? "Dars kunlari" : "Guruhlar"}
        </Link>
      )}
      <h1 style={{ marginBottom: 16 }}>
        {lessonDay ? `${lessonDay} - ${selectedGroup?.time || ""}` : groupId ? (selectedGroup?.name || "Guruh") : "Guruhlar"}
      </h1>
      {error && (
        <div style={{ color: "var(--u-danger)", marginBottom: 16 }}>{error}</div>
      )}

      {loading ? (
        <div>Yuklanmoqda...</div>
      ) : groupId && !selectedGroup ? (
        <div>Guruh topilmadi.</div>
      ) : lessonDay && !selectedLesson ? (
        <div>Bu dars kuni topilmadi.</div>
      ) : !groupId && groupedGroups.length === 0 ? (
        <div>Hozircha guruhlar mavjud emas.</div>
      ) : selectedGroup ? (
        lessonDay && selectedLesson ? (
          <div style={{ border: "1px solid var(--u-border)", borderRadius: 16, padding: 20, background: "var(--u-card-bg)", color: "var(--u-ink)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <p style={{ margin: 0, color: "var(--u-muted)" }}>
                Talabalar: {selectedLesson.studentCount} · {selectedLesson.day} · {selectedLesson.time}
              </p>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <span style={{ ...homeworkStatusStyle(hasPersistedHomework(selectedLesson, statusDate)), borderRadius: 999, padding: "8px 12px", fontWeight: 700 }}>
                  {hasPersistedHomework(selectedLesson, statusDate) ? "✓ Vazifa berilgan" : "✕ Vazifa berilmagan"}
                </span>
                <Link
                  to="/selectt"
                  state={{
                    homeworkContext: {
                      groupId: selectedLesson.id,
                      groupName: selectedLesson.name,
                      lessonDay: selectedLesson.day,
                      lessonTime: selectedLesson.time,
                      returnPath: `/guruhlar/${encodeURIComponent(selectedGroup.id)}/${encodeURIComponent(selectedLesson.day)}`,
                    },
                  }}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    background: "var(--u-action-bg)",
                    color: "var(--u-on-primary)",
                    borderRadius: 10,
                    padding: "10px 16px",
                    fontWeight: 700,
                    textDecoration: "none",
                  }}
                >
                  Homework qo‘shish
                </Link>
              </div>
            </div>
            <p style={{ margin: "10px 0 0", color: "var(--u-muted)", fontSize: 13 }}>
              Holat joriy hafta uchun. Oldingi homeworklar va natijalar tarixda saqlanadi.
            </p>
            {renderGroupDetails(selectedLesson)}
          </div>
        ) : (
          <div style={{ border: "1px solid var(--u-border)", borderRadius: 16, padding: 20, background: "var(--u-card-bg)", color: "var(--u-ink)" }}>
            <p style={{ margin: "0 0 16px", color: "var(--u-muted)" }}>Dars kunini tanlang:</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
              {selectedGroup.lessonSlots.map((slot) => (
                <Link
                  key={slot.id}
                  to={`/guruhlar/${encodeURIComponent(selectedGroup.id)}/${encodeURIComponent(slot.day)}`}
                  style={{
                    display: "grid",
                    gap: 6,
                    background: "var(--u-card-bg-strong)",
                    color: "var(--u-ink)",
                    border: "1px solid var(--u-border)",
                    borderRadius: 10,
                    padding: "10px 16px",
                    fontWeight: 700,
                    textDecoration: "none",
                  }}
                >
                  <span>{slot.day} · {slot.time}</span>
                  <span style={{ ...homeworkStatusStyle(hasPersistedHomework(slot, statusDate)), borderRadius: 999, padding: "4px 8px", fontSize: 12, textAlign: "center" }}>
                    {hasPersistedHomework(slot, statusDate) ? "✓ Vazifa berilgan" : "✕ Vazifa berilmagan"}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        )
      ) : (
        <div style={{ display: "grid", gap: 18 }}>
          {groupedGroups.map((group) => {
            const lessonsWithHomework = group.lessonSlots.filter((slot) => hasPersistedHomework(slot, statusDate)).length;

            return (
              <div key={group.id} style={{ border: "1px solid var(--u-border)", borderRadius: 16, padding: 20, background: "var(--u-card-bg)", color: "var(--u-ink)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
                  <div>
                    <h2 style={{ margin: 0 }}>{group.name}</h2>
                    <p style={{ margin: "8px 0 0" }}>Talabalar: {group.studentCount}</p>
                    <p style={{ margin: "4px 0 0" }}>{group.lessonSchedule}</p>
                  </div>
                  <div
                    style={{
                      ...homeworkStatusStyle(lessonsWithHomework === group.lessonSlots.length),
                      display: "inline-flex",
                      alignItems: "center",
                      borderRadius: 999,
                      padding: "8px 12px",
                      fontWeight: 700
                    }}
                    aria-label={`${lessonsWithHomework} of ${group.lessonSlots.length} lessons have homework`}
                  >
                    Vazifa: {lessonsWithHomework}/{group.lessonSlots.length} dars
                  </div>
                </div>

                <div style={{ marginTop: 16, display: "flex", justifyContent: "flex-end" }}>
                  <Link
                    to={`/guruhlar/${encodeURIComponent(group.id)}`}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      background: "var(--u-action-bg)",
                      color: "var(--u-on-primary)",
                      borderRadius: 10,
                      padding: "10px 16px",
                      fontWeight: 700,
                      textDecoration: "none",
                    }}
                  >
                    Guruhga kirish
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
