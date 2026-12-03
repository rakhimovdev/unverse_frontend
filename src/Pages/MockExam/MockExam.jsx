import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "../../Api/Axios";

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

function MockExam() {
    const navigate = useNavigate();
    const [session, setSession] = useState(null);
    const [results, setResults] = useState(null);
    const [samplePlayed, setSamplePlayed] = useState(false);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [audioError, setAudioError] = useState("");
    const redirectingRef = useRef(false);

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

    if (loading) {
        return <main className="mx-auto max-w-3xl px-5 py-16 text-center" role="status">Loading your exam…</main>;
    }

    if (error && !session) {
        return (
            <main className="mx-auto max-w-3xl px-5 py-16">
                <section className="rounded-3xl border border-red-200 bg-white p-8 shadow-sm">
                    <h1 className="text-2xl font-bold text-slate-900">Mock IELTS exam</h1>
                    <p className="mt-3 text-red-700" role="alert">{error}</p>
                    <button className="mt-6 rounded-xl bg-slate-900 px-5 py-3 font-semibold text-white" onClick={loadSession}>
                        Try again
                    </button>
                </section>
            </main>
        );
    }

    return (
        <main className="mx-auto min-h-[75vh] max-w-4xl px-4 py-10 sm:px-6 lg:py-16">
            <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl">
                <div className="bg-slate-900 px-6 py-8 text-white sm:px-10">
                    <p className="text-sm font-semibold uppercase tracking-[0.2em] text-cyan-300">BandUp · IELTS Mock Exam</p>
                    <h1 className="mt-3 text-3xl font-bold sm:text-4xl">
                        {session?.stage === "completed" ? "Exam completed" : "Your guided exam"}
                    </h1>
                    <p className="mt-3 max-w-2xl text-slate-300">
                        Complete each section in order. Your responses are saved as you work.
                    </p>
                </div>

                <div className="space-y-6 p-6 sm:p-10">
                    {error ? <p className="rounded-xl bg-red-50 p-4 text-red-700" role="alert">{error}</p> : null}

                    {session?.stage === "audio_check" ? (
                        <div>
                            <h2 className="text-xl font-bold text-slate-900">Check your audio</h2>
                            <p className="mt-2 text-slate-600">Play the sample tone and confirm that you can hear it before starting Listening.</p>
                            <button
                                type="button"
                                className="mt-5 rounded-xl border border-slate-300 px-5 py-3 font-semibold text-slate-800 hover:bg-slate-50"
                                onClick={playSample}
                            >
                                Play sample audio
                            </button>
                            {audioError ? <p className="mt-3 text-red-700" role="alert">{audioError}</p> : null}
                            <button
                                type="button"
                                className="mt-5 block rounded-xl bg-cyan-700 px-5 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                                disabled={!samplePlayed || busy}
                                onClick={confirmAudio}
                            >
                                I can hear the audio
                            </button>
                        </div>
                    ) : null}

                    {session?.stage?.startsWith("ready_") ? (
                        <div>
                            <h2 className="text-xl font-bold text-slate-900">Next: {SECTION_LABELS[session.stage]}</h2>
                            <p className="mt-2 text-slate-600">When you are ready, begin the next section. Your timer starts when you continue.</p>
                            <button
                                type="button"
                                className="mt-5 rounded-xl bg-cyan-700 px-5 py-3 font-semibold text-white disabled:opacity-50"
                                disabled={busy}
                                onClick={() => startSection(session.stage.replace("ready_", ""))}
                            >
                                {busy ? "Starting…" : `Start ${SECTION_LABELS[session.stage]}`}
                            </button>
                        </div>
                    ) : null}

                    {session?.stage === "completed" ? (
                        <div>
                            {results ? (
                                <div>
                                    <h2 className="text-xl font-bold text-slate-900">Your IELTS results</h2>
                                    <div className="mt-5 grid gap-4 sm:grid-cols-2">
                                        {[
                                            ["Listening", results.listening],
                                            ["Reading", results.reading],
                                            ["Writing", results.writing],
                                            ["Speaking", results.speaking],
                                            ["Academic Overall", results.academicOverall],
                                            ["General Training Overall", results.generalTrainingOverall]
                                        ].map(([label, band]) => (
                                            <div key={label} className="rounded-2xl border border-slate-200 p-5">
                                                <p className="text-sm font-medium text-slate-500">{label}</p>
                                                <p className="mt-1 text-3xl font-bold text-slate-900">{Number(band).toFixed(1)}</p>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            ) : (
                                <div>
                                    <h2 className="text-xl font-bold text-slate-900">Your exam is completed.</h2>
                                    <p className="mt-2 text-slate-600">Your results will be available after your Speaking score is added.</p>
                                    <p className="mt-4 text-sm text-slate-500" role="status">Your results are being prepared.</p>
                                </div>
                            )}
                        </div>
                    ) : null}
                </div>
            </section>
        </main>
    );
}

export default MockExam;
