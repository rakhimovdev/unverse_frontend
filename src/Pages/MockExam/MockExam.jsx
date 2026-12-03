import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
    ArrowRight,
    BookOpen,
    Check,
    Clock3,
    Headphones,
    LoaderCircle,
    LockKeyhole,
    PenLine,
    ShieldCheck,
    Sparkles,
    Volume2
} from "lucide-react";
import axios from "../../Api/Axios";
import { useAuth } from "../../context/AuthContext";

const SECTION_ROUTES = {
    listening: "/listening/audio",
    reading: "/reading",
    writing: "/writingpage"
};

const SECTION_LABELS = {
    ready_listening: "Listening",
    ready_reading: "Reading",
    ready_writing: "Writing"
};

const EXAM_STEPS = [
    {
        key: "listening",
        title: "Listening",
        duration: "30 minutes",
        icon: Headphones
    },
    {
        key: "reading",
        title: "Reading",
        duration: "60 minutes",
        icon: BookOpen
    },
    {
        key: "writing",
        title: "Writing",
        duration: "60 minutes",
        icon: PenLine
    }
];

function MockExam() {
    const navigate = useNavigate();
    const { user } = useAuth();
    const [session, setSession] = useState(null);
    const [results, setResults] = useState(null);
    const [samplePlayed, setSamplePlayed] = useState(false);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [audioError, setAudioError] = useState("");
    const redirectingRef = useRef(false);
    const firstName = user?.fullname?.trim().split(/\s+/)[0] || user?.username || "there";
    const completedSections = EXAM_STEPS.filter(
        ({ key }) => session?.sections?.[key] === "completed"
    ).length;
    const progressPercent = session?.stage === "completed"
        ? 100
        : Math.round((completedSections / EXAM_STEPS.length) * 100);

    const loadSession = useCallback(async () => {
        setError("");
        try {
            const response = await axios.get("/mock-exam/session");
            setSession(response.data);
        } catch (requestError) {
            setError(
                requestError.response?.data?.message ||
                    "Your mock exam could not be loaded. Please try again."
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadSession();
    }, [loadSession]);

    useEffect(() => {
        if (!session || redirectingRef.current) return;
        const section = session.stage;
        if (!["listening", "reading", "writing"].includes(section)) return;

        redirectingRef.current = true;
        axios
            .post(`/mock-exam/section/${section}/start`)
            .then(({ data }) => {
                const path = SECTION_ROUTES[section];
                const url =
                    section === "listening"
                        ? `${path}/${data.test._id}?mockExam=1`
                        : section === "reading"
                            ? `${path}/${data.test._id}?mockExam=1`
                            : `${path}/${data.test._id}?mockExam=1`;
                navigate(url, { replace: true });
            })
            .catch((requestError) => {
                setError(
                    requestError.response?.data?.message ||
                        "Your active exam section could not be reopened."
                );
                redirectingRef.current = false;
            });
    }, [navigate, session]);

    const loadResults = useCallback(async () => {
        try {
            const response = await axios.get("/mock-exam/results");
            setResults(response.data);
        } catch (requestError) {
            if (requestError.response?.status !== 403) {
                setError(
                    requestError.response?.data?.message ||
                        "Your results could not be loaded."
                );
            }
        }
    }, []);

    useEffect(() => {
        if (session?.stage !== "completed") return undefined;
        loadResults();
        const timer = window.setInterval(loadResults, 8000);
        return () => window.clearInterval(timer);
    }, [loadResults, session?.stage]);

    const playSample = async () => {
        setAudioError("");
        try {
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (!AudioContextClass) throw new Error("Audio playback is not supported by this browser.");
            const context = new AudioContextClass();
            await context.resume();
            const oscillator = context.createOscillator();
            const gain = context.createGain();
            oscillator.type = "sine";
            oscillator.frequency.value = 440;
            gain.gain.setValueAtTime(0.0001, context.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.12, context.currentTime + 0.04);
            gain.gain.setValueAtTime(0.12, context.currentTime + 0.75);
            gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.95);
            oscillator.connect(gain);
            gain.connect(context.destination);
            oscillator.start();
            oscillator.stop(context.currentTime + 0.96);
            oscillator.onended = () => context.close();
            setSamplePlayed(true);
        } catch (playError) {
            setAudioError(playError.message || "The sample audio could not be played.");
        }
    };

    const confirmAudio = async () => {
        setBusy(true);
        setError("");
        try {
            const response = await axios.post("/mock-exam/audio-check/confirm");
            setSession(response.data);
        } catch (requestError) {
            setError(requestError.response?.data?.message || "Audio confirmation failed.");
        } finally {
            setBusy(false);
        }
    };

    const startSection = async (section) => {
        setBusy(true);
        setError("");
        try {
            const { data } = await axios.post(`/mock-exam/section/${section}/start`);
            const path = SECTION_ROUTES[section];
            navigate(`${path}/${data.test._id}?mockExam=1`);
        } catch (requestError) {
            setError(requestError.response?.data?.message || "The next section could not be started.");
            await loadSession();
        } finally {
            setBusy(false);
        }
    };

    return (
        <main className="relative isolate min-h-[80vh] overflow-hidden bg-slate-50 px-4 py-8 sm:px-6 lg:py-12">
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
                <div className="absolute -left-32 -top-32 h-96 w-96 rounded-full bg-cyan-200/40 blur-3xl" />
                <div className="absolute -right-32 top-20 h-96 w-96 rounded-full bg-indigo-200/40 blur-3xl" />
                <div className="absolute bottom-0 left-1/3 h-72 w-72 rounded-full bg-teal-100/70 blur-3xl" />
            </div>

            <div className="mx-auto max-w-6xl">
                <header className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                        <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-cyan-100 bg-white/80 px-3 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-cyan-800 shadow-sm">
                            <Sparkles size={14} aria-hidden="true" />
                            IELTS mock session
                        </div>
                        <h1 className="text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">
                            Welcome back, {firstName}
                        </h1>
                        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 sm:text-base">
                            Your focused IELTS exam, with each section saved as you go.
                        </p>
                    </div>
                    {!loading && session ? (
                        <div className="inline-flex w-fit items-center gap-2 rounded-full border border-white bg-white/80 px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm">
                            <span className={`h-2.5 w-2.5 rounded-full ${session.stage === "completed" ? "bg-emerald-500" : "bg-cyan-500"}`} />
                            {session.stage === "completed" ? "Exam submitted" : "One-time exam"}
                        </div>
                    ) : null}
                </header>

                {loading ? (
                    <section className="rounded-[2rem] border border-white/80 bg-white/85 p-10 text-center shadow-xl shadow-slate-200/60 backdrop-blur">
                        <LoaderCircle className="mx-auto animate-spin text-cyan-700" size={34} aria-hidden="true" />
                        <p className="mt-4 font-semibold text-slate-800" role="status">Restoring your exam…</p>
                        <p className="mt-1 text-sm text-slate-500">Loading your saved progress and section.</p>
                    </section>
                ) : error && !session ? (
                    <section className="mx-auto max-w-2xl rounded-[2rem] border border-rose-100 bg-white/90 p-8 shadow-xl shadow-slate-200/60 backdrop-blur sm:p-10">
                        <div className="grid h-14 w-14 place-items-center rounded-2xl bg-rose-50 text-rose-600">
                            <ShieldCheck size={26} aria-hidden="true" />
                        </div>
                        <h2 className="mt-5 text-2xl font-bold text-slate-950">We couldn’t load your exam</h2>
                        <p className="mt-2 text-slate-600" role="alert">{error}</p>
                        <button
                            type="button"
                            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-slate-950 px-5 py-3 font-semibold text-white shadow-lg shadow-slate-900/15 transition hover:-translate-y-0.5 hover:bg-cyan-900 focus:outline-none focus:ring-4 focus:ring-cyan-200"
                            onClick={loadSession}
                        >
                            Try again <ArrowRight size={17} aria-hidden="true" />
                        </button>
                    </section>
                ) : (
                    <>
                        {error ? (
                            <p className="mb-5 rounded-2xl border border-rose-100 bg-rose-50/90 px-5 py-4 text-sm font-medium text-rose-800" role="alert">
                                {error}
                            </p>
                        ) : null}

                        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.65fr)_minmax(280px,0.8fr)]">
                            <section className="overflow-hidden rounded-[2rem] border border-white/80 bg-white/90 shadow-xl shadow-slate-200/60 backdrop-blur">
                                <div className="relative overflow-hidden bg-gradient-to-br from-slate-950 via-slate-900 to-cyan-950 px-6 py-7 text-white sm:px-9 sm:py-9">
                                    <div aria-hidden="true" className="absolute -right-12 -top-20 h-64 w-64 rounded-full border-[36px] border-white/[0.06]" />
                                    <div className="relative flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
                                        <div>
                                            <p className="text-xs font-bold uppercase tracking-[0.2em] text-cyan-300">Your exam roadmap</p>
                                            <h2 className="mt-3 max-w-lg text-2xl font-bold leading-tight sm:text-3xl">
                                                {session?.stage === "completed" ? "You made it through." : "Three sections. One focused session."}
                                            </h2>
                                            <p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">
                                                Move at your own pace between sections. Your progress stays safely saved.
                                            </p>
                                        </div>
                                        <div className="flex shrink-0 items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.07] px-4 py-3">
                                            <div className="grid h-11 w-11 place-items-center rounded-xl bg-cyan-400/15 text-cyan-200">
                                                <LockKeyhole size={21} aria-hidden="true" />
                                            </div>
                                            <div>
                                                <p className="text-xl font-bold">{completedSections}/{EXAM_STEPS.length}</p>
                                                <p className="text-xs text-slate-300">sections complete</p>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <div className="space-y-8 p-5 sm:p-8">
                                    <div>
                                        <div className="mb-3 flex items-center justify-between text-xs font-semibold text-slate-500">
                                            <span>EXAM PROGRESS</span>
                                            <span>{progressPercent}%</span>
                                        </div>
                                        <div
                                            className="h-2 overflow-hidden rounded-full bg-slate-100"
                                            role="progressbar"
                                            aria-label="Exam progress"
                                            aria-valuemin={0}
                                            aria-valuemax={100}
                                            aria-valuenow={progressPercent}
                                        >
                                            <div
                                                className="h-full rounded-full bg-gradient-to-r from-cyan-600 to-teal-400 transition-all duration-500"
                                                style={{ width: `${progressPercent}%` }}
                                            />
                                        </div>
                                    </div>

                                    <ol className="grid gap-3 sm:grid-cols-3">
                                        {EXAM_STEPS.map((step) => {
                                            const status = session?.sections?.[step.key] || "not_started";
                                            const isComplete = status === "completed";
                                            const isCurrent =
                                                session?.stage === step.key ||
                                                session?.stage === `ready_${step.key}` ||
                                                (session?.stage === "audio_check" && step.key === "listening");
                                            const Icon = step.icon;

                                            return (
                                                <li
                                                    key={step.key}
                                                    className={`rounded-2xl border p-4 transition ${
                                                        isComplete
                                                            ? "border-emerald-100 bg-emerald-50/70"
                                                            : isCurrent
                                                                ? "border-cyan-200 bg-cyan-50/80 shadow-sm shadow-cyan-100"
                                                                : "border-slate-100 bg-slate-50/80"
                                                    }`}
                                                >
                                                    <div className="flex items-start justify-between">
                                                        <span className={`grid h-10 w-10 place-items-center rounded-xl ${
                                                            isComplete
                                                                ? "bg-emerald-100 text-emerald-700"
                                                                : isCurrent
                                                                    ? "bg-cyan-100 text-cyan-800"
                                                                    : "bg-white text-slate-500"
                                                        }`}>
                                                            {isComplete ? <Check size={19} aria-hidden="true" /> : <Icon size={19} aria-hidden="true" />}
                                                        </span>
                                                        <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${
                                                            isComplete
                                                                ? "bg-emerald-100 text-emerald-800"
                                                                : isCurrent
                                                                    ? "bg-cyan-100 text-cyan-800"
                                                                    : "bg-white text-slate-500"
                                                        }`}>
                                                            {isComplete ? "Done" : isCurrent ? (session?.stage === `ready_${step.key}` || session?.stage === "audio_check" ? "Next up" : "In progress") : "Locked"}
                                                        </span>
                                                    </div>
                                                    <h3 className="mt-4 font-bold text-slate-900">{step.title}</h3>
                                                    <p className="mt-1 text-xs text-slate-500">{step.duration}</p>
                                                </li>
                                            );
                                        })}
                                    </ol>

                                    <div className="border-t border-slate-100 pt-7">
                                        {session?.stage === "audio_check" ? (
                                            <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
                                                <div>
                                                    <div className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-cyan-800">
                                                        <Volume2 size={17} aria-hidden="true" />
                                                        Get set up
                                                    </div>
                                                    <h3 className="mt-2 text-2xl font-bold text-slate-950">Check your audio</h3>
                                                    <p className="mt-2 max-w-xl text-sm leading-6 text-slate-600">
                                                        Play the sample tone, check your headphones or speakers, then confirm you can hear it to unlock Listening.
                                                    </p>
                                                </div>
                                                <div className="flex flex-col gap-3 sm:flex-row md:flex-col">
                                                    <button
                                                        type="button"
                                                        className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-cyan-300 hover:bg-cyan-50 focus:outline-none focus:ring-4 focus:ring-cyan-100"
                                                        onClick={playSample}
                                                    >
                                                        <Headphones size={17} aria-hidden="true" />
                                                        Play sample tone
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-700 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-cyan-900/15 transition hover:-translate-y-0.5 hover:bg-cyan-800 focus:outline-none focus:ring-4 focus:ring-cyan-200 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:translate-y-0"
                                                        disabled={!samplePlayed || busy}
                                                        onClick={confirmAudio}
                                                    >
                                                        {busy ? <LoaderCircle className="animate-spin" size={17} aria-hidden="true" /> : <Check size={17} aria-hidden="true" />}
                                                        I can hear the audio
                                                    </button>
                                                </div>
                                                {audioError ? (
                                                    <p className="md:col-span-2 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">
                                                        {audioError}
                                                    </p>
                                                ) : null}
                                            </div>
                                        ) : null}

                                        {session?.stage?.startsWith("ready_") ? (() => {
                                            const section = session.stage.replace("ready_", "");
                                            const step = EXAM_STEPS.find((item) => item.key === section);
                                            const Icon = step?.icon || BookOpen;
                                            return (
                                                <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                                                    <div className="flex items-start gap-4">
                                                        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-cyan-100 text-cyan-800">
                                                            <Icon size={23} aria-hidden="true" />
                                                        </span>
                                                        <div>
                                                            <p className="text-xs font-bold uppercase tracking-[0.16em] text-cyan-800">You’re ready</p>
                                                            <h3 className="mt-1 text-2xl font-bold text-slate-950">Start {SECTION_LABELS[session.stage]}</h3>
                                                            <p className="mt-1 text-sm text-slate-600">
                                                                {step?.duration} · Your timer begins when you start.
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-700 px-5 py-3.5 font-semibold text-white shadow-lg shadow-cyan-900/15 transition hover:-translate-y-0.5 hover:bg-cyan-800 focus:outline-none focus:ring-4 focus:ring-cyan-200 disabled:cursor-wait disabled:opacity-60"
                                                        disabled={busy}
                                                        onClick={() => startSection(section)}
                                                    >
                                                        {busy ? <LoaderCircle className="animate-spin" size={18} aria-hidden="true" /> : null}
                                                        {busy ? "Starting…" : `Start ${SECTION_LABELS[session.stage]}`}
                                                        {!busy ? <ArrowRight size={18} aria-hidden="true" /> : null}
                                                    </button>
                                                </div>
                                            );
                                        })() : null}

                                        {session?.stage === "completed" ? (
                                            results ? (
                                                <div>
                                                    <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                                                        <div>
                                                            <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">Your report is ready</p>
                                                            <h3 className="mt-1 text-2xl font-bold text-slate-950">Your IELTS results</h3>
                                                        </div>
                                                        <p className="text-sm text-slate-500">Bands are shown on the IELTS 0–9 scale.</p>
                                                    </div>
                                                    <div className="mt-5 grid gap-3 sm:grid-cols-2">
                                                        {[
                                                            ["Listening", results.listening],
                                                            ["Reading", results.reading],
                                                            ["Writing", results.writing],
                                                            ["Speaking", results.speaking]
                                                        ].map(([label, band]) => (
                                                            <div key={label} className="flex items-center justify-between rounded-2xl border border-slate-100 bg-slate-50/80 px-5 py-4">
                                                                <span className="font-semibold text-slate-700">{label}</span>
                                                                <span className="text-2xl font-black tabular-nums text-slate-950">{Number(band).toFixed(1)}</span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                                                        {[
                                                            ["Academic Overall", results.academicOverall],
                                                            ["General Training Overall", results.generalTrainingOverall]
                                                        ].map(([label, band], index) => (
                                                            <div key={label} className={`rounded-2xl p-5 text-white ${
                                                                index === 0
                                                                    ? "bg-gradient-to-br from-cyan-700 to-teal-600"
                                                                    : "bg-gradient-to-br from-indigo-700 to-violet-600"
                                                            }`}>
                                                                <p className="text-sm font-medium text-white/80">{label}</p>
                                                                <p className="mt-1 text-4xl font-black tracking-tight tabular-nums">{Number(band).toFixed(1)}</p>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            ) : (
                                                <div className="flex items-start gap-4 rounded-2xl border border-amber-100 bg-amber-50/80 p-5 sm:p-6">
                                                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-800">
                                                        <Clock3 size={21} aria-hidden="true" />
                                                    </span>
                                                    <div>
                                                        <h3 className="text-lg font-bold text-slate-950">Your results are being prepared</h3>
                                                        <p className="mt-1 text-sm leading-6 text-slate-600">
                                                            Your exam is complete. Results will appear here after your Speaking score is added and final processing is complete.
                                                        </p>
                                                    </div>
                                                </div>
                                            )
                                        ) : null}
                                    </div>
                                </div>
                            </section>

                            <aside className="space-y-5">
                                <section className="rounded-[2rem] border border-white/80 bg-white/85 p-6 shadow-lg shadow-slate-200/50 backdrop-blur sm:p-7">
                                    <div className="flex items-center gap-3">
                                        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-indigo-50 text-indigo-700">
                                            <Clock3 size={21} aria-hidden="true" />
                                        </span>
                                        <div>
                                            <h2 className="font-bold text-slate-950">Exam format</h2>
                                            <p className="text-xs text-slate-500">Timed, guided sections</p>
                                        </div>
                                    </div>
                                    <div className="mt-5 space-y-3">
                                        {EXAM_STEPS.map(({ key, title, duration, icon: Icon }) => (
                                            <div key={key} className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
                                                <span className="flex items-center gap-2.5 text-sm font-medium text-slate-700">
                                                    <Icon size={16} className="text-slate-500" aria-hidden="true" />
                                                    {title}
                                                </span>
                                                <span className="text-xs font-semibold text-slate-500">{duration}</span>
                                            </div>
                                        ))}
                                    </div>
                                </section>

                                <section className="rounded-[2rem] bg-gradient-to-br from-cyan-800 to-teal-700 p-6 text-white shadow-lg shadow-cyan-900/15 sm:p-7">
                                    <span className="grid h-11 w-11 place-items-center rounded-2xl bg-white/15 text-cyan-100">
                                        <ShieldCheck size={22} aria-hidden="true" />
                                    </span>
                                    <h2 className="mt-4 text-lg font-bold">Your exam, your pace</h2>
                                    <p className="mt-2 text-sm leading-6 text-cyan-50/90">
                                        Your work saves automatically. If you leave or refresh, you’ll return to the same section with its remaining time.
                                    </p>
                                    <div className="mt-5 flex items-center gap-2 border-t border-white/15 pt-4 text-xs font-semibold text-cyan-100">
                                        <LockKeyhole size={15} aria-hidden="true" />
                                        One attempt · Sections stay in order
                                    </div>
                                </section>
                            </aside>
                        </div>
                    </>
                )}
            </div>
        </main>
    );
}

export default MockExam;
