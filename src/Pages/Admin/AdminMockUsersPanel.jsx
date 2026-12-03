import React, { useCallback, useEffect, useState } from "react";
import axios from "../../Api/Axios";

const formatBand = (value) => value == null || value === "" || !Number.isFinite(Number(value)) ? "—" : Number(value).toFixed(1);
const formatDate = (value) => value ? new Date(value).toLocaleString() : "—";
const criteriaLabels = {
    taskAchievement: "Task Achievement",
    taskResponse: "Task Response",
    coherence: "Coherence and Cohesion",
    lexical: "Lexical Resource",
    grammar: "Grammatical Range and Accuracy"
};

function WritingAssessment({ task, label, assessmentKey, essayKey, question }) {
    const assessment = task?.[assessmentKey];
    return (
        <section className="mt-4 rounded-xl border border-slate-200 p-4">
            <h4 className="font-semibold">{label} · Band {formatBand(assessment?.taskBand)} · {task?.[essayKey === "task1Essay" ? "task1WordCount" : "task2WordCount"] || 0} words</h4>
            <p className="mt-2 text-sm text-slate-600"><strong>Prompt:</strong> {question || "—"}</p>
            <pre className="mt-3 max-h-56 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm">{task?.[essayKey] || "No response submitted."}</pre>
            {assessment ? <div className="mt-3 space-y-3">
                {Object.entries(assessment.criteria || {}).map(([criterion, value]) => (
                    <div key={criterion}>
                        <p className="font-medium">{criteriaLabels[criterion] || criterion}: {formatBand(value.band)}</p>
                        <p className="text-sm text-slate-600">{value.feedback}</p>
                    </div>
                ))}
            </div> : <p className="mt-3 text-sm text-slate-500">AI assessment not available yet.</p>}
            {assessment?.strengths?.length ? <p className="mt-3 text-sm"><strong>Strengths:</strong> {assessment.strengths.join("; ")}</p> : null}
            {assessment?.weaknesses?.length ? <p className="mt-2 text-sm"><strong>Weaknesses:</strong> {assessment.weaknesses.join("; ")}</p> : null}
        </section>
    );
}

function AdminMockUsersPanel({ active }) {
    const [items, setItems] = useState([]);
    const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
    const [search, setSearch] = useState("");
    const [searchInput, setSearchInput] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [actionMessage, setActionMessage] = useState("");
    const [selectedExam, setSelectedExam] = useState(null);
    const [detailLoading, setDetailLoading] = useState(false);
    const [savingUser, setSavingUser] = useState(false);
    const [savingSpeaking, setSavingSpeaking] = useState(false);
    const [retrying, setRetrying] = useState(false);
    const [form, setForm] = useState({ fullname: "", username: "", email: "", password: "" });
    const [speakingBand, setSpeakingBand] = useState("");

    const loadUsers = useCallback(async (page = 1, term = search) => {
        setLoading(true);
        setError("");
        try {
            const response = await axios.get("/admin/mock-users", {
                params: { page, limit: 10, search: term }
            });
            setItems(response.data.items || []);
            setPagination(response.data.pagination || { page: 1, pages: 1, total: 0 });
        } catch (requestError) {
            setError(requestError.response?.data?.message || "Mock users could not be loaded.");
        } finally {
            setLoading(false);
        }
    }, [search]);

    useEffect(() => {
        if (active) loadUsers(1);
    }, [active, loadUsers]);

    const openScore = async (examId) => {
        setDetailLoading(true);
        setError("");
        try {
            const response = await axios.get(`/admin/mock-users/${examId}`);
            setSelectedExam(response.data);
            setSpeakingBand(response.data.speakingBand == null ? "" : String(response.data.speakingBand));
        } catch (requestError) {
            setError(requestError.response?.data?.message || "Exam scores could not be loaded.");
        } finally {
            setDetailLoading(false);
        }
    };

    const createUser = async (event) => {
        event.preventDefault();
        setSavingUser(true);
        setError("");
        setActionMessage("");
        try {
            await axios.post("/admin/mock-users", form);
            setForm({ fullname: "", username: "", email: "", password: "" });
            setActionMessage("Mock user created.");
            await loadUsers(1, search);
        } catch (requestError) {
            setError(requestError.response?.data?.message || "Mock user could not be created.");
        } finally {
            setSavingUser(false);
        }
    };

    const saveSpeaking = async (event) => {
        event.preventDefault();
        const band = Number(speakingBand);
        if (!Number.isFinite(band) || band < 0 || band > 9 || !Number.isInteger(band * 2)) {
            setError("Speaking band must be from 0 to 9 in 0.5 increments.");
            return;
        }
        setSavingSpeaking(true);
        setError("");
        try {
            await axios.post(`/admin/mock-users/${selectedExam.id}/speaking`, { band });
            setActionMessage("Speaking band saved.");
            await openScore(selectedExam.id);
            await loadUsers(pagination.page, search);
        } catch (requestError) {
            setError(requestError.response?.data?.message || "Speaking band could not be saved.");
        } finally {
            setSavingSpeaking(false);
        }
    };

    const retryAi = async () => {
        setRetrying(true);
        setError("");
        try {
            await axios.post(`/admin/mock-users/${selectedExam.id}/retry-ai`);
            setActionMessage("AI Writing grading queued.");
            await openScore(selectedExam.id);
        } catch (requestError) {
            setError(requestError.response?.data?.message || "AI grading could not be retried.");
        } finally {
            setRetrying(false);
        }
    };

    if (!active) return null;
    const user = selectedExam?.user || {};
    const getStageLabel = (stage) => stage?.replaceAll("_", " ") || "Not started";

    return (
        <section className="space-y-5">
            <section className="admin-card">
                <h2>Create a mock user</h2>
                <form className="admin-form" onSubmit={createUser}>
                    <div className="admin-form__grid">
                        <input required placeholder="Full name" value={form.fullname} onChange={(event) => setForm((current) => ({ ...current, fullname: event.target.value }))} />
                        <input required type="email" placeholder="Email" value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} />
                        <input placeholder="Username (optional)" value={form.username} onChange={(event) => setForm((current) => ({ ...current, username: event.target.value }))} />
                        <input required minLength={6} type="password" placeholder="Temporary password" value={form.password} onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))} />
                    </div>
                    <button className="btn btn--primary" type="submit" disabled={savingUser}>{savingUser ? "Creating…" : "Create mock user"}</button>
                </form>
            </section>

            <section className="admin-card">
                <h2>Mock users</h2>
                <form
                    className="mb-4 flex flex-wrap gap-2"
                    onSubmit={(event) => {
                        event.preventDefault();
                        setSearch(searchInput.trim());
                        loadUsers(1, searchInput.trim());
                    }}
                >
                    <input className="min-w-[220px] flex-1 rounded-lg border border-slate-300 px-3 py-2" type="search" placeholder="Search name, username, or email" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} />
                    <button className="btn btn--ghost" type="submit">Search</button>
                </form>
                {error ? <p className="mb-3 rounded-lg bg-red-50 p-3 text-red-700" role="alert">{error}</p> : null}
                {actionMessage ? <p className="mb-3 rounded-lg bg-emerald-50 p-3 text-emerald-800" role="status">{actionMessage}</p> : null}
                {loading ? <p role="status">Loading mock users…</p> : items.length ? (
                    <div className="overflow-x-auto">
                        <table className="min-w-full text-left text-sm">
                            <thead><tr className="border-b border-slate-200 text-slate-500"><th className="p-3">Name / login</th><th className="p-3">Stage / status</th><th className="p-3">Completed</th><th className="p-3">AI Writing</th><th className="p-3">Speaking</th><th className="p-3">Score</th></tr></thead>
                            <tbody>
                                {items.map((item) => (
                                    <tr key={item._id} className="border-b border-slate-100">
                                        <td className="p-3"><strong>{item.fullname || `${item.name} ${item.lastname}`}</strong><br /><span className="text-slate-500">{item.username || item.email} · {item.email}</span></td>
                                        <td className="p-3 capitalize">{getStageLabel(item.examStage)} · {item.examStatus.replaceAll("_", " ")}</td>
                                        <td className="p-3">{formatDate(item.completedAt)}</td>
                                        <td className="p-3 capitalize">{item.aiWritingStatus}</td>
                                        <td className="p-3 capitalize">{item.speakingStatus}</td>
                                        <td className="p-3"><button className="btn btn--ghost" type="button" disabled={!item.examId} onClick={() => openScore(item.examId)}>Score</button></td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        <div className="mt-4 flex items-center justify-between gap-3">
                            <span>{pagination.total} users</span>
                            <div className="flex gap-2">
                                <button className="btn btn--ghost" disabled={pagination.page <= 1} onClick={() => loadUsers(pagination.page - 1)}>Previous</button>
                                <span className="self-center">{pagination.page} / {Math.max(1, pagination.pages)}</span>
                                <button className="btn btn--ghost" disabled={pagination.page >= pagination.pages} onClick={() => loadUsers(pagination.page + 1)}>Next</button>
                            </div>
                        </div>
                    </div>
                ) : <p>No mock users found.</p>}
            </section>

            {detailLoading ? <div className="admin-card" role="status">Loading exam details…</div> : null}
            {selectedExam ? (
                <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/60 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedExam(null); }}>
                    <section className="mx-auto my-6 max-w-4xl rounded-2xl bg-white p-5 shadow-2xl sm:p-8" role="dialog" aria-modal="true" aria-labelledby="mock-exam-score-title">
                        <div className="flex items-start justify-between gap-4">
                            <div>
                                <h2 id="mock-exam-score-title" className="text-2xl font-bold">{user.fullname || `${user.name || ""} ${user.lastname || ""}`}</h2>
                                <p className="text-slate-600">{user.username || user.email} · {user.email}</p>
                            </div>
                            <button type="button" className="btn btn--ghost" onClick={() => setSelectedExam(null)}>Close</button>
                        </div>
                        <p className="mt-3 capitalize text-slate-500">Stage: {getStageLabel(selectedExam.stage)} · Completed: {formatDate(selectedExam.completedAt)}</p>
                        <div className="mt-5 grid gap-4 sm:grid-cols-2">
                            <div className="rounded-xl border p-4"><h3 className="font-semibold">Listening · {selectedExam.listening.testName}</h3><p>Raw score: {selectedExam.listening.rawScore ?? "—"} / {selectedExam.listening.rawTotal ?? "—"}</p><p>Band: {formatBand(selectedExam.listening.academicBand)}</p></div>
                            <div className="rounded-xl border p-4"><h3 className="font-semibold">Reading · {selectedExam.reading.testName}</h3><p>Raw score: {selectedExam.reading.rawScore ?? "—"} / {selectedExam.reading.rawTotal ?? "—"}</p><p>Academic band: {formatBand(selectedExam.reading.academicBand)} · General band: {formatBand(selectedExam.reading.generalBand)}</p></div>
                        </div>
                        <section className="mt-5 rounded-xl border p-4">
                            <h3 className="font-semibold">Writing · {selectedExam.writing.testName} · Status: {selectedExam.writing.aiStatus}</h3>
                            <p className="mt-1">Writing band: {formatBand(selectedExam.writing.writingBand)} · Model: {selectedExam.writing.aiModel || "—"}</p>
                            {selectedExam.writing.aiError ? <p className="mt-2 text-red-700">{selectedExam.writing.aiError}</p> : null}
                            <WritingAssessment task={selectedExam.writing} label="Task 1" assessmentKey="task1Assessment" essayKey="task1Essay" question={selectedExam.writing.task1Question} />
                            <WritingAssessment task={selectedExam.writing} label="Task 2" assessmentKey="task2Assessment" essayKey="task2Essay" question={selectedExam.writing.task2Question} />
                            {selectedExam.writing.aiStatus === "failed" ? <button className="btn btn--ghost mt-4" disabled={retrying} onClick={retryAi}>{retrying ? "Retrying…" : "Retry AI grading"}</button> : null}
                        </section>
                        <form className="mt-5 flex flex-wrap items-end gap-3 rounded-xl border p-4" onSubmit={saveSpeaking}>
                            <div>
                                <label className="mb-1 block font-semibold" htmlFor="speaking-band">Speaking band (0–9, steps of 0.5)</label>
                                <input id="speaking-band" type="number" min="0" max="9" step="0.5" required value={speakingBand} onChange={(event) => setSpeakingBand(event.target.value)} className="rounded-lg border border-slate-300 px-3 py-2" />
                            </div>
                            <button className="btn btn--primary" type="submit" disabled={savingSpeaking}>{savingSpeaking ? "Saving…" : "Save Speaking band"}</button>
                        </form>
                    </section>
                </div>
            ) : null}
        </section>
    );
}

export default AdminMockUsersPanel;
