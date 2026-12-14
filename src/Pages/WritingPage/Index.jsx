import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import axios from "../../Api/Axios";
import FullscreenButton from "../../components/student-test/FullscreenButton";
import { getBackendAssetURL } from "../../config";
import { createAttemptKey } from "../../utils/resultAttempt";
import "./App.css";

const TASKS = [
    { key: "task1", label: "Task 1" },
    { key: "task2", label: "Task 2" }
];

function Index() {
    const { id } = useParams();
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const homeworkId = searchParams.get("homeworkId") || "";
    const isMockExam = searchParams.get("mockExam") === "1";
    const token = localStorage.getItem("token");
    const [test, setTest] = useState(null);
    const [activeTask, setActiveTask] = useState("task1");
    const [answers, setAnswers] = useState({ task1: "", task2: "" });
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);
    const [timeLeft, setTimeLeft] = useState(60 * 60);
    const startedAtRef = useRef(new Date());
    const pageRef = useRef(null);
    const mockExamLoadedRef = useRef(false);
    const submitInProgressRef = useRef(false);

    useEffect(() => {
        const getTest = async () => {
            mockExamLoadedRef.current = false;
            setError("");
            try {
                const res = await axios.get(
                    isMockExam ? "/mock-exam/section/writing" : `/posts/${id}`,
                    { headers: token ? { Authorization: `Bearer ${token}` } : {} }
                );
                const sectionData = isMockExam ? res.data : null;
                const writingTest = isMockExam ? res.data.test : res.data;
                if (!writingTest) throw new Error("The Writing test could not be loaded.");
                setTest(writingTest);
                if (isMockExam) {
                    setAnswers({
                        task1: sectionData.answers?.[0]?.[0] || "",
                        task2: sectionData.answers?.[0]?.[1] || ""
                    });
                    setTimeLeft(sectionData.remainingSeconds);
                    startedAtRef.current = new Date(sectionData.startedAt);
                } else {
                    setAnswers({ task1: "", task2: "" });
                    setTimeLeft(60 * 60);
                    startedAtRef.current = new Date();
                }
                mockExamLoadedRef.current = true;
            } catch (requestError) {
                if (isMockExam && requestError.response?.status === 403) {
                    navigate("/mock-exam", { replace: true });
                    return;
                }
                setError(
                    requestError.response?.data?.message ||
                        requestError.message ||
                        "The Writing test could not be loaded."
                );
            }
        };

        getTest();
    }, [id, isMockExam, navigate, token]);

    useEffect(() => {
        if (timeLeft <= 0) return;

        const intervalId = setInterval(() => {
            setTimeLeft((prev) => (prev > 0 ? prev - 1 : 0));
        }, 1000);

        return () => clearInterval(intervalId);
    }, [timeLeft]);

    useEffect(() => {
        if (!isMockExam || !mockExamLoadedRef.current) return undefined;
        const timer = window.setTimeout(() => {
            axios.put("/mock-exam/section/writing/progress", {
                task1Essay: answers.task1,
                task2Essay: answers.task2
            }).catch((requestError) => {
                if (requestError.response?.status === 409 || requestError.response?.status === 403) {
                    navigate("/mock-exam", { replace: true });
                } else {
                    setError(
                        requestError.response?.data?.message ||
                            "Your Writing answers could not be saved."
                    );
                }
            });
        }, 400);
        return () => window.clearTimeout(timer);
    }, [answers.task1, answers.task2, isMockExam, navigate]);

    const formatTime = (totalSeconds) => {
        const hours = Math.floor(totalSeconds / 3600)
            .toString()
            .padStart(2, "0");
        const minutes = Math.floor((totalSeconds % 3600) / 60)
            .toString()
            .padStart(2, "0");
        const seconds = Math.floor(totalSeconds % 60)
            .toString()
            .padStart(2, "0");

        return `${hours}:${minutes}:${seconds}`;
    };

    const countWords = (value) => {
        const trimmed = value.trim();
        if (!trimmed) return 0;
        return trimmed.split(/\s+/).length;
    };

    const wordCounts = useMemo(
        () => ({
            task1: countWords(answers.task1),
            task2: countWords(answers.task2)
        }),
        [answers.task1, answers.task2]
    );

    const handleSubmit = useCallback(async () => {
        if (submitInProgressRef.current) return;
        if (isMockExam) {
            submitInProgressRef.current = true;
            setSaving(true);
            setError("");
            try {
                await axios.post("/mock-exam/section/writing/submit", {
                    task1Essay: answers.task1,
                    task2Essay: answers.task2
                });
                navigate("/mock-exam", { replace: true });
            } catch (requestError) {
                if (requestError.response?.status === 409 || requestError.response?.status === 403) {
                    navigate("/mock-exam", { replace: true });
                } else {
                    setError(
                        requestError.response?.data?.message ||
                            "Your Writing answers could not be submitted."
                    );
                }
            } finally {
                submitInProgressRef.current = false;
                setSaving(false);
            }
            return;
        }
        if (!answers.task1.trim() || !answers.task2.trim()) {
            setError("Ikkala task uchun javob yozing!");
            return;
        }

        setSaving(true);
        setError("");

        try {
            const attemptKey = createAttemptKey("writing", test._id);

            // 1️⃣ SAVE JAVOB
            await axios.post(
                "/scorew/response",
                {
                    writingId: test._id,
                    homeworkId: homeworkId || undefined,
                    task1Answer: answers.task1.trim(),
                    task2Answer: answers.task2.trim(),
                    attemptKey
                },
                {
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }
            );

            // 2️⃣ AI CHECK (TASK 1)
            const aiTask1 = await axios.post(
                "/ai/writing/grade",
                {
                    essay: answers.task1.trim(),
                    task: "task1",
                    language: "uz",
                    prompt: test.task1Text || (test.task === "task1" ? test.taskText : "") || test.task1Topic || test.topic,
                    writingId: test._id,
                    attemptKey,
                    homeworkId: homeworkId || undefined
                },
                {
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }
            );

            // 3️⃣ AI CHECK (TASK 2)
            const aiTask2 = await axios.post(
                "/ai/writing/grade",
                {
                    essay: answers.task2.trim(),
                    task: "task2",
                    language: "uz",
                    prompt: test.task2Text || test.taskText || test.task2Topic || test.task1Topic || test.topic,
                    writingId: test._id,
                    attemptKey,
                    homeworkId: homeworkId || undefined,
                    startedAt: startedAtRef.current.toISOString(),
                    completedAt: new Date().toISOString(),
                    timeSpent: Math.round((Date.now() - startedAtRef.current.getTime()) / 1000)
                },
                {
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }
            );

            console.log("AI Task1:", aiTask1.data);
            console.log("AI Task2:", aiTask2.data);

            const overallBand =
                aiTask2.data?.overall?.scores?.overall ??
                aiTask2.data?.result?.scores?.overall ??
                null;

            if (overallBand != null) {
                alert(`AI tekshiruv tugadi! Overall band: ${overallBand}`);
            } else {
                alert("AI tekshiruv tugadi!");
            }

        } catch (err) {
            console.error("Xatolik:", err.response?.data || err);
            const message = err.response?.data?.message;
            setError(message || "AI tekshiruvda xatolik bo'ldi!");
        }

        setSaving(false);
    }, [answers.task1, answers.task2, homeworkId, isMockExam, navigate, test, token]);

    useEffect(() => {
        if (isMockExam && timeLeft === 0 && !submitInProgressRef.current) {
            handleSubmit();
        }
    }, [handleSubmit, isMockExam, timeLeft]);

    if (!test) {
        return (
            <main className="mx-auto max-w-3xl px-5 py-16">
                {error ? <p className="text-red-700" role="alert">{error}</p> : <p role="status">Loading Writing test…</p>}
            </main>
        );
    }

    const sharedTopic = test.task1Topic || test.topic || "";

    const resolveImageSrc = (value) => {
        if (!value) return "";
        if (value.startsWith("http") || value.startsWith("data:")) return value;
        return getBackendAssetURL(value);
    };

    const task1 = {
        topic: sharedTopic,
        type: test.task1Type || "academic",
        image: test.task1Image || test.image || "",
        text: test.task1Text || (test.task === "task1" ? test.taskText : "") || ""
    };

    const task2 = {
        topic: sharedTopic,
        text: test.task2Text || test.taskText || ""
    };

    return (
        <div className="writing-test-page" ref={pageRef}>
            <div className="writing-test-header">
                <div>
                    <p className="writing-test-eyebrow">IELTS Writing</p>
                    <h1>Writing Test</h1>
                </div>
                <div className="writing-test-meta">
                    <FullscreenButton
                        targetRef={pageRef}
                        className="writing-test-fullscreen"
                        onError={setError}
                    />
                    <div
                        className={`writing-test-timer ${timeLeft === 0 ? "is-done" : ""
                            }`}
                        aria-live="polite"
                    >
                        <span className="writing-test-timer-label">Time left</span>
                        <span className="writing-test-timer-value">
                            {formatTime(timeLeft)}
                        </span>
                    </div>
                    <div className="writing-test-wordcounts">
                        <span>Task 1: {wordCounts.task1} words</span>
                        <span>Task 2: {wordCounts.task2} words</span>
                    </div>
                </div>
                <div className="writing-test-switch" role="tablist" aria-label="Task switch">
                    {TASKS.map((task) => (
                        <button
                            key={task.key}
                            type="button"
                            className={`writing-test-switch-btn ${activeTask === task.key ? "active" : ""
                                }`}
                            onClick={() => setActiveTask(task.key)}
                            aria-pressed={activeTask === task.key}
                        >
                            {task.label}
                        </button>
                    ))}
                </div>
            </div>

            <div
                className={`writing-test-carousel ${activeTask === "task2" ? "is-task2" : ""
                    }`}
            >
                <div className="writing-test-track">
                    <div className="writing-test-panel">
                        <div className="writing-test-card">
                            <div className="writing-test-prompt">
                                <h2>Task 1</h2>
                                <p className="writing-test-topic">{task1.topic}</p>
                                {task1.image ? (
                                    <img src={resolveImageSrc(task1.image)} alt="task 1" />
                                ) : task1.type === "general" ? null : (
                                    <div className="no-image">Bu task uchun rasm yo'q.</div>
                                )}
                                {task1.text ? (
                                    <div
                                        className="task-text"
                                        dangerouslySetInnerHTML={{ __html: task1.text }}
                                    />
                                ) : (
                                    <div className="no-image">Bu task uchun matn yo'q.</div>
                                )}
                            </div>
                            <div className="writing-test-answer">
                                <h3>Task 1 Answer</h3>
                                <div className="writing-test-answer-meta">
                                    <span className="writing-test-wordcount">
                                        {wordCounts.task1} words
                                    </span>
                                </div>
                                <textarea
                                    value={answers.task1}
                                    onChange={(e) => {
                                        setAnswers((prev) => ({
                                            ...prev,
                                            task1: e.target.value
                                        }));
                                        if (error) setError("");
                                    }}
                                    placeholder="Task 1 javobingiz..."
                                />
                            </div>
                        </div>
                    </div>

                    <div className="writing-test-panel">
                        <div className="writing-test-card">
                            <div className="writing-test-prompt">
                                <h2>Task 2</h2>
                                <p className="writing-test-topic">{task2.topic}</p>
                                {task2.text ? (
                                    <div
                                        className="task-text"
                                        dangerouslySetInnerHTML={{ __html: task2.text }}
                                    />
                                ) : (
                                    <div className="no-image">Bu task uchun matn yo'q.</div>
                                )}
                            </div>
                            <div className="writing-test-answer">
                                <h3>Task 2 Answer</h3>
                                <div className="writing-test-answer-meta">
                                    <span className="writing-test-wordcount">
                                        {wordCounts.task2} words
                                    </span>
                                </div>
                                <textarea
                                    value={answers.task2}
                                    onChange={(e) => {
                                        setAnswers((prev) => ({
                                            ...prev,
                                            task2: e.target.value
                                        }));
                                        if (error) setError("");
                                    }}
                                    placeholder="Task 2 javobingiz..."
                                />
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {error && <p className="writing-test-error">{error}</p>}

            <button
                onClick={handleSubmit}
                className="writing-test-save"
                disabled={saving}
            >
                {saving ? "Saving..." : "Save Both Answers"}
            </button>
        </div>
    );
}

export default Index;
