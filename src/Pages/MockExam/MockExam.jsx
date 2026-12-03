import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
    ArrowRight,
    BookOpen,
    Check,
    CheckCircle2,
    Clock3,
    Headphones,
    LoaderCircle,
    LockKeyhole,
    Mic2,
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

const STEP_STYLES = {
    locked: {
        card: "border-white/10 bg-white/5 opacity-50 cursor-not-allowed",
        icon: "bg-slate-800 text-slate-400",
        badge: "border-slate-700 bg-slate-800 text-slate-400",
        label: "Locked"
    },
    ready: {
        card: "border-cyan-400/40 bg-cyan-400/10 hover:border-cyan-300/60",
        icon: "bg-cyan-400/15 text-cyan-200",
        badge: "border-cyan-300/25 bg-cyan-400/10 text-cyan-200",
        label: "Ready"
    },
    inProgress: {
        card: "border-amber-400/40 bg-amber-400/10",
        icon: "bg-amber-400/15 text-amber-200",
        badge: "border-amber-300/25 bg-amber-400/10 text-amber-200",
        label: "In progress"
    },
    done: {
        card: "border-emerald-400/30 bg-emerald-400/[0.08]",
        icon: "bg-emerald-400/15 text-emerald-200",
        badge: "border-emerald-300/25 bg-emerald-400/10 text-emerald-200",
        label: "Done"
    }
};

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
    const completedSections = session?.stage === "completed"
        ? EXAM_STEPS.length
        : EXAM_STEPS.filter(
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
        <main className="mock-exam-page relative isolate min-h-screen overflow-hidden bg-slate-950 px-4 py-8 text-slate-100 sm:px-6 sm:py-12">
            <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
                <div className="absolute -left-40 -top-48 h-[34rem] w-[34rem] rounded-full bg-cyan-800/20 blur-3xl" />
                <div className="absolute -right-40 top-12 h-[32rem] w-[32rem] rounded-full bg-blue-800/20 blur-3xl" />
                <div className="absolute bottom-0 left-1/3 h-80 w-80 rounded-full bg-indigo-900/20 blur-3xl" />
            </div>

            <div className="mx-auto max-w-5xl">
                {loading ? (
                    <div className="space-y-6" role="status" aria-label="Loading your exam">
                        <div className="animate-pulse motion-reduce:animate-none rounded-3xl border border-white/10 bg-white/5 p-6 sm:p-8">
                            <div className="h-4 w-36 rounded bg-white/10" />
                            <div className="mt-4 h-9 max-w-sm rounded-lg bg-white/10" />
                            <div className="mt-3 h-4 max-w-xl rounded bg-white/10" />
                            <div className="mt-8 h-2 rounded-full bg-white/10" />
                        </div>
                        <div className="grid gap-4 md:grid-cols-3">
                            {EXAM_STEPS.map((step) => (
                                <div key={step.key} className="animate-pulse motion-reduce:animate-none h-40 rounded-2xl border border-white/10 bg-white/5 p-5">
                                    <div className="h-10 w-10 rounded-xl bg-white/10" />
                                    <div className="mt-5 h-5 w-28 rounded bg-white/10" />
                                    <div className="mt-3 h-4 w-20 rounded bg-white/10" />
                                </div>
                            ))}
                        </div>
                        <p className="sr-only">Restoring your saved progress…</p>
                    </div>
                ) : error && !session ? (
                    <section className="rounded-3xl border border-rose-400/25 bg-rose-950/30 p-6 shadow-2xl shadow-black/20 backdrop-blur sm:p-8">
                        <div className="flex items-start gap-4">
                            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-rose-400/10 text-rose-300">
                                <ShieldCheck size={23} aria-hidden="true" />
                            </span>
                            <div>
                                <h1 className="text-2xl font-bold text-slate-100 after:!content-none">We couldn’t load your exam</h1>
                                <p className="mt-2 text-sm leading-6 text-rose-100/80" role="alert">{error}</p>
                                <button
                                    type="button"
                                    className="mt-5 inline-flex items-center gap-2 rounded-xl bg-cyan-700 px-5 py-3 font-semibold text-white transition duration-200 motion-reduce:transition-none hover:bg-cyan-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"
                                    onClick={loadSession}
                                >
                                    Try again <ArrowRight size={17} aria-hidden="true" />
                                </button>
                            </div>
                        </div>
                    </section>
                ) : (
                    <>
                        <header className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                            <div>
                                <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-cyan-300/20 bg-cyan-400/10 px-3 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-cyan-200">
                                    <Sparkles size={14} aria-hidden="true" />
                                    BandUp · IELTS mock exam
                                </div>
                                <h1 className="text-3xl font-bold tracking-tight text-slate-100 sm:text-4xl after:!content-none">
                                    {session?.stage === "completed" ? "Your exam report" : `Welcome back, ${firstName}`}
                                </h1>
                                <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400 sm:text-base">
                                    {session?.stage === "completed"
                                        ? results
                                            ? "Your IELTS results are available below."
                                            : "Your IELTS bands will appear here once your results are ready."
                                        : "Your guided exam, saved progress, and next step — all in one place."}
                                </p>
                            </div>
                            <span className={`inline-flex w-fit items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold ${
                                session?.stage === "completed"
                                    ? "border-emerald-300/20 bg-emerald-400/10 text-emerald-200"
                                    : "border-white/10 bg-white/5 text-slate-300"
                            }`}>
                                {session?.stage === "completed"
                                    ? <CheckCircle2 size={15} aria-hidden="true" />
                                    : <span className="h-2 w-2 rounded-full bg-cyan-300" />}
                                {session?.stage === "completed" ? "Exam completed" : "One attempt"}
                            </span>
                        </header>

                        {error ? (
                            <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-rose-400/25 bg-rose-950/30 px-4 py-4 text-sm text-rose-100 sm:flex-row sm:items-center sm:justify-between" role="alert">
                                <span>{error}</span>
                                <button
                                    type="button"
                                    className="w-fit rounded-lg border border-rose-300/20 px-3 py-2 font-semibold transition duration-200 motion-reduce:transition-none hover:bg-rose-400/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
                                    onClick={loadSession}
                                >
                                    Retry
                                </button>
                            </div>
                        ) : null}

                        <section className="rounded-3xl border border-white/10 bg-white/5 p-5 shadow-2xl shadow-black/20 backdrop-blur-xl transition duration-200 motion-reduce:transition-none hover:border-white/20 sm:p-6">
                            {session?.stage !== "completed" ? (
                                <>
                            <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                                <div>
                                    <p className="text-xs font-bold uppercase tracking-[0.2em] text-cyan-300">Your exam roadmap</p>
                                    <h2 className="mt-2 text-xl font-bold text-slate-100 after:!content-none sm:text-2xl">
                                        {session?.stage === "completed" ? "A complete IELTS profile" : "Listening → Reading → Writing"}
                                    </h2>
                                    <p className="mt-1 text-sm text-slate-400">
                                        Complete each section in order. Your work saves automatically.
                                    </p>
                                </div>
                                <div className="rounded-xl border border-white/10 bg-slate-900/70 px-4 py-3 sm:min-w-48">
                                    <div className="flex items-center justify-between gap-4 text-xs font-semibold text-slate-300">
                                        <span>Exam progress</span>
                                        <span className="tabular-nums">{completedSections}/{EXAM_STEPS.length} sections complete · {progressPercent}%</span>
                                    </div>
                                    <div
                                        className="mt-3 h-2 overflow-hidden rounded-full bg-white/10"
                                        role="progressbar"
                                        aria-label="Exam progress"
                                        aria-valuemin={0}
                                        aria-valuemax={100}
                                        aria-valuenow={progressPercent}
                                    >
                                        <div
                                            className="h-full rounded-full bg-gradient-to-r from-cyan-500 via-sky-400 to-blue-400 transition-all duration-500 motion-reduce:transition-none"
                                            style={{ width: `${progressPercent}%` }}
                                        />
                                    </div>
                                </div>
                            </div>

                                    <div className="relative mt-6">
                                        <div aria-hidden="true" className="pointer-events-none absolute left-[16.666%] right-[16.666%] top-10 hidden h-px bg-white/10 md:block" />
                                        <ol className="relative grid grid-cols-1 gap-3 md:grid-cols-3 md:gap-4">
                                        {EXAM_STEPS.map((step) => {
                                            const status = session?.sections?.[step.key] || "not_started";
                                            const isDone = session?.stage === "completed" || status === "completed";
                                            const isReady = session?.stage === `ready_${step.key}`;
                                            const isInProgress = session?.stage === step.key;
                                            const state = isDone ? "done" : isReady ? "ready" : isInProgress ? "inProgress" : "locked";
                                            const style = STEP_STYLES[state];
                                            const Icon = step.icon;
                                            const badgeIcon = isDone
                                                ? <Check size={12} aria-hidden="true" />
                                                : state === "locked"
                                                    ? <LockKeyhole size={12} aria-hidden="true" />
                                                    : null;

                                            return (
                                                <li
                                                    key={step.key}
                                                    aria-current={isReady || isInProgress ? "step" : undefined}
                                                    className={`relative z-10 rounded-2xl border p-4 text-center transition duration-200 motion-reduce:transition-none ${style.card}`}
                                                >
                                                    <div className={`mx-auto grid h-12 w-12 place-items-center rounded-xl ${style.icon}`}>
                                                        {isDone ? <Check size={21} aria-hidden="true" /> : <Icon size={21} aria-hidden="true" />}
                                                    </div>
                                                    <h3 className="mt-3 font-bold text-slate-100">{step.title}</h3>
                                                    <p className="mt-1 text-xs text-slate-400">{step.duration}</p>
                                                    <span className={`mx-auto mt-3 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${style.badge}`}>
                                                        {badgeIcon}
                                                        {state === "ready" || state === "inProgress" ? (
                                                            <span className={`h-1.5 w-1.5 rounded-full ${
                                                                state === "ready"
                                                                    ? "animate-pulse bg-cyan-300 motion-reduce:animate-none"
                                                                    : "bg-amber-300"
                                                            }`} />
                                                        ) : null}
                                                        {style.label}
                                                    </span>
                                                </li>
                                            );
                                        })}
                                        </ol>
                                    </div>

                                    <div className="mt-6 border-t border-white/10 pt-6">
                                        {session?.stage === "audio_check" ? (
                                            <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-5 sm:p-6">
                                              <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
                                                <div>
                                                    <div className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-cyan-300">
                                                        <Volume2 size={17} aria-hidden="true" />
                                                        Before you begin
                                                    </div>
                                                    <h3 className="mt-2 text-xl font-bold text-slate-100">Check your audio</h3>
                                                    <p className="mt-2 max-w-xl text-sm leading-6 text-slate-400">
                                                        Play the sample tone and confirm you can hear it before starting Listening.
                                                    </p>
                                                </div>
                                                <div className="flex flex-col gap-3 sm:flex-row md:flex-col">
                                                    <button
                                                        type="button"
                                                        className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-semibold text-slate-100 transition duration-200 motion-reduce:transition-none hover:border-white/25 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"
                                                        onClick={playSample}
                                                    >
                                                        <Headphones size={17} aria-hidden="true" />
                                                        Play sample tone
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-700 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-cyan-950/40 transition duration-200 motion-reduce:transition-none hover:bg-cyan-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 disabled:cursor-not-allowed disabled:opacity-50"
                                                        disabled={!samplePlayed || busy}
                                                        onClick={confirmAudio}
                                                    >
                                                        {busy ? <LoaderCircle className="animate-spin motion-reduce:animate-none" size={17} aria-hidden="true" /> : <Check size={17} aria-hidden="true" />}
                                                        I can hear the audio
                                                    </button>
                                                </div>
                                                {audioError ? (
                                                    <p className="mt-4 rounded-xl border border-rose-300/20 bg-rose-950/40 px-4 py-3 text-sm text-rose-100" role="alert">
                                                        {audioError}
                                                    </p>
                                                ) : null}
                                              </div>
                                            </div>
                                        ) : null}

                                        {session?.stage?.startsWith("ready_") ? (() => {
                                            const section = session.stage.replace("ready_", "");
                                            const step = EXAM_STEPS.find((item) => item.key === section);
                                            const Icon = step?.icon || BookOpen;
                                            return (
                                                <div className="flex flex-col gap-5 rounded-2xl border border-cyan-300/20 bg-cyan-400/[0.06] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                                                    <div className="flex items-start gap-4">
                                                        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-cyan-400/10 text-cyan-200">
                                                            <Icon size={23} aria-hidden="true" />
                                                        </span>
                                                        <div>
                                                            <p className="text-xs font-bold uppercase tracking-[0.16em] text-cyan-300">You’re ready</p>
                                                            <h3 className="mt-1 text-2xl font-bold text-slate-100 after:!content-none">Start {SECTION_LABELS[session.stage]}</h3>
                                                            <p className="mt-1 text-sm text-slate-400">
                                                                {step?.duration} · Your timer begins when you start.
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-700 px-5 py-3.5 font-semibold text-white shadow-lg shadow-cyan-950/40 transition duration-200 motion-reduce:transition-none hover:-translate-y-0.5 motion-reduce:hover:translate-y-0 hover:bg-cyan-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 disabled:cursor-wait disabled:opacity-60"
                                                        disabled={busy}
                                                        onClick={() => startSection(section)}
                                                    >
                                                        {busy ? <LoaderCircle className="animate-spin motion-reduce:animate-none" size={18} aria-hidden="true" /> : null}
                                                        {busy ? "Starting…" : `Start ${SECTION_LABELS[session.stage]}`}
                                                        {!busy ? <ArrowRight size={18} aria-hidden="true" /> : null}
                                                    </button>
                                                </div>
                                            );
                                        })() : null}
                                    </div>
                                </>
                            ) : null}

                                        {session?.stage === "completed" ? (
                                            results ? (
                                                <div className="space-y-5">
                                                    <div className="flex items-center gap-3 rounded-2xl border border-emerald-300/20 bg-emerald-400/[0.07] px-4 py-3">
                                                        <CheckCircle2 className="shrink-0 text-emerald-300" size={21} aria-hidden="true" />
                                                        <div>
                                                            <p className="font-semibold text-emerald-100">Results available</p>
                                                            <p className="text-xs text-emerald-100/70">Your IELTS result profile is ready.</p>
                                                        </div>
                                                    </div>

                                                    <section className="rounded-2xl border border-white/10 bg-gradient-to-br from-slate-900 to-indigo-950/80 p-5 sm:p-6">
                                                        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                                                            <div>
                                                                <p className="text-xs font-bold uppercase tracking-[0.16em] text-cyan-300">Overall bands</p>
                                                                <h3 className="mt-1 text-xl font-bold text-slate-100 after:!content-none">Your IELTS results</h3>
                                                            </div>
                                                            <p className="text-xs text-slate-400">Bands are shown on the IELTS 0–9 scale.</p>
                                                        </div>
                                                        <div className="mt-5 grid gap-3 sm:grid-cols-2">
                                                            {[
                                                                ["Academic Overall", results.academicOverall],
                                                                ["General Training Overall", results.generalTrainingOverall]
                                                            ].map(([label, band], index) => (
                                                                <div
                                                                    key={label}
                                                                    className={`rounded-2xl border p-5 ${
                                                                        index === 0
                                                                            ? "border-cyan-300/20 bg-cyan-400/[0.08]"
                                                                            : "border-indigo-300/20 bg-indigo-400/[0.08]"
                                                                    }`}
                                                                >
                                                                    <p className="text-sm font-medium text-slate-300">{label}</p>
                                                                    <p className="mt-2 text-5xl font-bold tracking-tight tabular-nums text-white">{Number(band).toFixed(1)}</p>
                                                                    <p className="mt-1 text-xs text-slate-400">Overall band score</p>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </section>

                                                    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                                                        {[
                                                            ["Listening", results.listening, Headphones],
                                                            ["Reading", results.reading, BookOpen],
                                                            ["Writing", results.writing, PenLine],
                                                            ["Speaking", results.speaking, Mic2]
                                                        ].map(([label, band, Icon]) => {
                                                            const score = Number(band);
                                                            const barWidth = `${Math.max(0, Math.min(100, (score / 9) * 100))}%`;
                                                            return (
                                                                <article key={label} className="rounded-2xl border border-white/10 bg-white/5 p-4 transition duration-200 motion-reduce:transition-none hover:border-white/20 sm:p-5">
                                                                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-300">
                                                                        <Icon size={16} className="text-cyan-300" aria-hidden="true" />
                                                                        {label}
                                                                    </div>
                                                                    <p className="mt-4 text-4xl font-bold tabular-nums text-white">{score.toFixed(1)}</p>
                                                                    <p className="mt-1 text-xs text-slate-500">Band / 9</p>
                                                                    <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/10">
                                                                        <div className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-blue-400" style={{ width: barWidth }} />
                                                                    </div>
                                                                </article>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                            ) : (
                                                <div className="space-y-4">
                                                    <div className="flex items-center gap-3 rounded-2xl border border-emerald-300/20 bg-emerald-400/[0.07] px-4 py-3">
                                                        <CheckCircle2 className="shrink-0 text-emerald-300" size={21} aria-hidden="true" />
                                                        <div>
                                                            <p className="font-semibold text-emerald-100">Exam submitted</p>
                                                            <p className="text-xs text-emerald-100/70">Your responses have been submitted.</p>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-start gap-4 rounded-2xl border border-white/10 bg-white/5 p-5 sm:p-6" role="status" aria-live="polite">
                                                        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-cyan-400/10 text-cyan-200">
                                                            <Clock3 size={21} aria-hidden="true" />
                                                        </span>
                                                        <div>
                                                            <h3 className="text-lg font-bold text-slate-100 after:!content-none">Your results are being prepared</h3>
                                                            <p className="mt-1 text-sm leading-6 text-slate-400">
                                                                Your results will be available after your Speaking score is added and final processing is complete.
                                                            </p>
                                                            <LoaderCircle className="mt-4 animate-spin motion-reduce:animate-none text-cyan-300" size={18} aria-hidden="true" />
                                                        </div>
                                                    </div>
                                                </div>
                                            )
                                        ) : null}
                        </section>

                        {session?.stage !== "completed" ? (
                        <div className="mt-6 grid gap-6 md:grid-cols-2">
                            <section className="rounded-2xl border border-white/10 bg-white/5 p-5 shadow-lg shadow-black/10 backdrop-blur transition duration-200 motion-reduce:transition-none hover:border-white/20 sm:p-6">
                                <div className="flex items-center gap-3">
                                    <span className="grid h-11 w-11 place-items-center rounded-xl bg-blue-400/10 text-blue-200">
                                        <Clock3 size={21} aria-hidden="true" />
                                    </span>
                                    <div>
                                        <h2 className="font-bold text-slate-100 after:!content-none">Exam format</h2>
                                        <p className="mt-0.5 text-xs text-slate-400">Timed, guided sections</p>
                                    </div>
                                </div>
                                <ul className="mt-5 space-y-2.5">
                                    {EXAM_STEPS.map(({ key, title, duration, icon: Icon }) => (
                                        <li key={key} className="flex items-center justify-between rounded-xl border border-white/5 bg-slate-900/60 px-3.5 py-3">
                                            <span className="flex items-center gap-2.5 text-sm font-medium text-slate-300">
                                                <Icon size={16} className="text-cyan-300" aria-hidden="true" />
                                                {title}
                                            </span>
                                            <span className="text-xs font-semibold text-slate-400">{duration}</span>
                                        </li>
                                    ))}
                                </ul>
                            </section>

                            <section className="rounded-2xl border border-white/10 bg-white/5 p-5 shadow-lg shadow-black/10 backdrop-blur transition duration-200 motion-reduce:transition-none hover:border-white/20 sm:p-6">
                                <div className="flex items-center gap-3">
                                    <span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-400/10 text-emerald-200">
                                        <ShieldCheck size={21} aria-hidden="true" />
                                    </span>
                                    <div>
                                        <h2 className="font-bold text-slate-100 after:!content-none">Your exam, your pace</h2>
                                        <p className="mt-0.5 text-xs text-slate-400">A calm, uninterrupted session</p>
                                    </div>
                                </div>
                                <p className="mt-5 text-sm leading-6 text-slate-400">
                                    Your work saves automatically. If you refresh or leave, you’ll return to the same section with its remaining time.
                                </p>
                                <div className="mt-5 flex flex-wrap gap-2">
                                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/15 bg-emerald-400/[0.07] px-3 py-1.5 text-xs font-semibold text-emerald-200">
                                        <Check size={13} aria-hidden="true" /> Autosaved
                                    </span>
                                    <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-300/15 bg-cyan-400/[0.07] px-3 py-1.5 text-xs font-semibold text-cyan-200">
                                        <LockKeyhole size={13} aria-hidden="true" /> One attempt
                                    </span>
                                    <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-300/15 bg-indigo-400/[0.07] px-3 py-1.5 text-xs font-semibold text-indigo-200">
                                        <ArrowRight size={13} aria-hidden="true" /> Sections stay in order
                                    </span>
                                </div>
                            </section>
                        </div>
                        ) : null}
                    </>
                )}
            </div>
        </main>
    );
}

export default MockExam;
