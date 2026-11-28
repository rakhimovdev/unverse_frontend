import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import axios from "../../Api/Axios";

const sectionMeta = {
  reading: {
    label: "Reading",
    path: (id) => `/reading/${id}`,
    action: "Readingni boshlash",
  },
  listening: {
    label: "Listening",
    path: (id) => `/listening/audio/${id}`,
    action: "Listeningni boshlash",
  },
  writing: {
    label: "Writing",
    path: (id) => `/writingpage/${id}`,
    action: "Writingni boshlash",
  },
};

export default function StudentHomeworkDashboard() {
  const [assignments, setAssignments] = useState([]);
  const [completedTests, setCompletedTests] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let isMounted = true;

    const loadHomework = async () => {
      try {
        setLoading(true);
        setError("");

        const [homeworkResponse, resultsResponse] = await Promise.all([
          axios.get("/student/homework"),
          axios.get("/results")
        ]);

        if (!isMounted) return;

        const finishedSet = new Set();
        (resultsResponse.data || []).forEach((result) => {
          const moduleKey = String(result?.moduleType || "").toLowerCase();
          const testId = result?.testId ? String(result.testId) : "";
          const homeworkId = result?.homeworkId ? String(result.homeworkId) : "";
          if (!moduleKey || !testId || !homeworkId) return;
          finishedSet.add(`${homeworkId}:${moduleKey}:${testId}`);
        });

        setAssignments(homeworkResponse.data || []);
        setCompletedTests(finishedSet);
      } catch (requestError) {
        if (!isMounted) return;
        setError(requestError.response?.data?.message || "Vazifalar yuklanmadi.");
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    loadHomework();
    return () => {
      isMounted = false;
    };
  }, []);

  const hasAssignments = assignments.length > 0;

  const sectionStatus = useMemo(() => {
    return (assignment, sectionName) => {
      const testId = assignment?.sections?.[sectionName]?.testId || assignment?.[`${sectionName}TestId`];
      if (!testId) {
      return "Tayinlanmagan";
      }
    const key = `${assignment.id}:${sectionName}:${String(testId)}`;
    return completedTests.has(key) ? "Bajarilgan" : "Ishlanmagan";
    };
  }, [completedTests]);

  if (loading) {
    return (
      <div style={{ maxWidth: 1100, margin: "32px auto", padding: "0 20px", color: "var(--u-ink)" }}>
        <h1>Vazifalar</h1>
        <p>Yuklanmoqda...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ maxWidth: 1100, margin: "32px auto", padding: "0 20px", color: "var(--u-ink)" }}>
        <h1>Vazifalar</h1>
        <div style={{ color: "var(--u-danger)" }}>{error}</div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1100, margin: "32px auto", padding: "0 20px", color: "var(--u-ink)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 20 }}>
        <h1 style={{ margin: 0 }}>Vazifalar</h1>
        <a
          href="/results-center"
          style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", background: "var(--u-action-bg)", color: "var(--u-on-primary)", padding: "10px 16px", borderRadius: 10, textDecoration: "none", fontWeight: 700 }}
        >
          Past Results
        </a>
      </div>

      {!hasAssignments ? (
        <div style={{ border: "1px solid var(--u-border)", borderRadius: 16, padding: 20, background: "var(--u-card-bg)", color: "var(--u-ink)" }}>
          Sizga tayinlangan vazifa mavjud emas.
        </div>
      ) : (
        <div style={{ display: "grid", gap: 18 }}>
          {assignments.map((assignment) => {
            const totalSections = Object.keys(sectionMeta).filter((key) => {
              const id = assignment?.sections?.[key]?.testId || assignment?.[`${key}TestId`];
              return Boolean(id);
            }).length;

            return (
              <div key={assignment.id} style={{ border: "1px solid var(--u-border)", borderRadius: 16, background: "var(--u-card-bg)", color: "var(--u-ink)", padding: 20 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 12, flexWrap: "wrap" }}>
                  <div>
                    <h2 style={{ margin: 0 }}>{assignment.title}</h2>
                    <p style={{ margin: "8px 0 0", color: "var(--u-muted)" }}>
                      {assignment.groupName} · {assignment.lessonDate || "-"} {assignment.lessonTime ? `(${assignment.lessonTime})` : ""}
                    </p>
                  </div>
                  <span style={{ background: "var(--u-tint)", color: "var(--u-ink)", borderRadius: 999, padding: "8px 12px", fontSize: 12, fontWeight: 700 }}>
                    {totalSections ? `${totalSections} section` : "No sections"}
                  </span>
                </div>

                <div style={{ marginTop: 16, display: "grid", gap: 8 }}>
                  {assignment.lessonDate && (
                    <div><strong>Dars:</strong> {assignment.lessonDate} {assignment.lessonTime ? `- ${assignment.lessonTime}` : ""}</div>
                  )}
                  {assignment.dueDate && (
                    <div><strong>Topshirish muddati:</strong> {assignment.dueDate} {assignment.dueTime ? `${assignment.dueTime}` : ""}</div>
                  )}
                  {assignment.instructions && (
                    <div><strong>Ko'rsatmalar:</strong> {assignment.instructions}</div>
                  )}
                  {assignment.extraInfo && (
                    <div style={{ whiteSpace: "pre-wrap" }}><strong>Qo'shimcha ma'lumot:</strong> {assignment.extraInfo}</div>
                  )}
                </div>

                <div style={{ marginTop: 18, display: "grid", gap: 12 }}>
                  {Object.entries(sectionMeta).map(([key, meta]) => {
                    const testId = assignment?.sections?.[key]?.testId || assignment?.[`${key}TestId`];
                    if (!testId) return null;

                    return (
                      <div key={key} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", padding: "12px 14px", border: "1px solid var(--u-border)", borderRadius: 12, background: "var(--u-card-bg-strong)", color: "var(--u-ink)" }}>
                        <div>
                          <strong>{meta.label}</strong>
                          <div style={{ color: "var(--u-muted)", fontSize: 13 }}>
                            Status: {sectionStatus(assignment, key)}
                          </div>
                        </div>

                        <Link
                          to={`${meta.path(testId)}?homeworkId=${encodeURIComponent(assignment.id)}`}
                          style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", background: "var(--u-action-bg)", color: "var(--u-on-primary)", padding: "10px 16px", borderRadius: 10, textDecoration: "none", fontWeight: 700 }}
                        >
                          {meta.action}
                        </Link>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
