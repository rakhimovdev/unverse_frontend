import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useLocation, useNavigate, useParams, Link } from "react-router-dom";
import axios from "../../Api/Axios";
import TestCompletionScreen from "../../components/results/TestCompletionScreen";
import ResolvingPrompt from "../../components/results/ResolvingPrompt";
import HighlightPopover from "../../components/student-test/HighlightPopover";
import StudentTestNavigation from "../../components/student-test/StudentTestNavigation";
import TestSettings from "../../components/student-test/TestSettings";
import useAutoSubmitAtZero from "../../components/student-test/useAutoSubmitAtZero";
import { parseMcqOptions } from "../../utils/mcq";
import { renderHtmlWithQuestionTokens } from "../../utils/questionMarkup";
import { createAttemptKey } from "../../utils/resultAttempt";
import { resolveListeningAudioURL } from "../../utils/audioUrls";
import {
    formatWordLimit,
    getDisabledMatchingOptions,
    parseExtendedQuestionToken,
    parseWordLimit,
} from "../../utils/questionTokenSupport";
import "./Solving.css";

const MARKER_REGEX = /\[\[([^\]]+)\]\]/g;
const TFNG_OPTIONS = ["True", "False", "Not Given"];
const YNNG_OPTIONS = ["Yes", "No", "Not Given"];
const DEFAULT_MC_OPTIONS = ["A", "B", "C", "D"];
const HIGHLIGHT_CLASSES = ["highlight-yellow", "highlight-green", "highlight-pink", "highlight-note"];
const createTextWalker = (container) =>
    document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
        acceptNode: (node) => {
            if (!node.nodeValue || !node.nodeValue.trim()) {
                return NodeFilter.FILTER_REJECT;
            }
            const parent = node.parentElement;
            if (!parent || parent.closest("input, select, option, textarea, button, script, style")) {
                return NodeFilter.FILTER_REJECT;
            }
            if (parent.closest(".listening-highlight-toolbar")) {
                return NodeFilter.FILTER_REJECT;
            }
            return NodeFilter.FILTER_ACCEPT;
        },
    });

const getFilteredTextLength = (container, range) => {
    const walker = createTextWalker(container);
    let length = 0;

    while (walker.nextNode()) {
        const node = walker.currentNode;
        if (!range.intersectsNode(node)) continue;

        const start = range.startContainer === node ? range.startOffset : 0;
        const end =
            range.endContainer === node
                ? range.endOffset
                : node.nodeValue?.length || 0;
        if (start < end) length += end - start;
    }

    return length;
};

const createRangeFromOffsets = (container, { start, end }) => {
    const walker = createTextWalker(container);
    const range = document.createRange();
    let current = 0;
    let startNode = null;
    let endNode = null;
    let startOffset = 0;
    let endOffset = 0;

    while (walker.nextNode()) {
        const node = walker.currentNode;
        const next = current + (node.nodeValue?.length || 0);
        if (!startNode && start <= next) {
            startNode = node;
            startOffset = Math.max(0, start - current);
        }
        if (!endNode && end <= next) {
            endNode = node;
            endOffset = Math.max(0, end - current);
            break;
        }
        current = next;
    }

    if (!startNode || !endNode) return null;
    range.setStart(startNode, Math.min(startOffset, startNode.nodeValue.length));
    range.setEnd(endNode, Math.min(endOffset, endNode.nodeValue.length));
    return range;
};

const unwrapHighlight = (span) => {
    const parent = span.parentNode;
    if (!parent) return;
    while (span.firstChild) parent.insertBefore(span.firstChild, span);
    parent.removeChild(span);
    parent.normalize();
};

const removeAllHighlights = (container) => {
    if (!container) return;
    container.querySelectorAll(`.${HIGHLIGHT_CLASSES.join(", .")}`).forEach(unwrapHighlight);
};

const wrapRangeInClass = (container, range, className, note = "") => {
    const walker = createTextWalker(container);
    const nodes = [];
    while (walker.nextNode()) {
        if (range.intersectsNode(walker.currentNode)) nodes.push(walker.currentNode);
    }

    nodes.forEach((node) => {
        const text = node.nodeValue || "";
        const start = node === range.startContainer ? range.startOffset : 0;
        const end = node === range.endContainer ? range.endOffset : text.length;
        if (start >= end) return;

        const fragment = document.createDocumentFragment();
        if (start) fragment.appendChild(document.createTextNode(text.slice(0, start)));
        const span = document.createElement("span");
        span.className = className || "highlight-note";
        span.textContent = text.slice(start, end);
        if (note) {
            span.dataset.note = "true";
            span.title = note;
        }
        fragment.appendChild(span);
        if (end < text.length) fragment.appendChild(document.createTextNode(text.slice(end)));
        node.parentNode.replaceChild(fragment, node);
    });
};

const normalizeTokenType = (rawType) =>
    rawType
        .toLowerCase()
        .replace(/&nbsp;/g, " ")
        .replace(/[^a-z]/g, "");

const normalizeOptionsString = (rawOptions) =>
    rawOptions ? rawOptions.replace(/&nbsp;/g, " ").trim() : "";

const parseOptions = (rawOptions, fallbackOptions) => {
    const cleaned = normalizeOptionsString(rawOptions);
    if (!cleaned) return fallbackOptions;

    const keyword = cleaned.toLowerCase().replace(/[^a-z]/g, "");

    if (
        keyword === "tfng" ||
        keyword === "truefalse" ||
        keyword === "truefalsenotgiven"
    ) {
        return TFNG_OPTIONS;
    }

    if (
        keyword === "yn" ||
        keyword === "ynng" ||
        keyword === "yesno" ||
        keyword === "yesnonotgiven"
    ) {
        return YNNG_OPTIONS;
    }

    return cleaned
        .split("|")
        .map((opt) => opt.trim())
        .filter(Boolean);
};

const parseCheckboxOptions = (rawOptions, fallbackOptions, fallbackMax = 2) => {
    const cleaned = normalizeOptionsString(rawOptions);
    if (!cleaned) {
        return { max: fallbackMax, options: fallbackOptions };
    }

    const parts = cleaned.split(/:(.+)/s);
    const maybeMax = Number.parseInt(parts[0], 10);

    if (Number.isFinite(maybeMax) && maybeMax > 0) {
        const optionsSource = parts[1] || "";
        return {
            max: maybeMax,
            options: parseOptions(optionsSource, fallbackOptions),
        };
    }

    return {
        max: fallbackMax,
        options: parseOptions(cleaned, fallbackOptions),
    };
};

const getAudioMime = (src) => {
    if (!src) return "audio/mpeg";
    const lower = src.toLowerCase();
    if (lower.endsWith(".m4a") || lower.endsWith(".mp4") || lower.includes("audio/mp4")) {
        return "audio/mp4";
    }
    if (lower.endsWith(".ogg") || lower.includes("audio/ogg")) return "audio/ogg";
    if (lower.endsWith(".wav") || lower.includes("audio/wav")) return "audio/wav";
    if (lower.endsWith(".webm") || lower.includes("audio/webm")) return "audio/webm";
    return "audio/mpeg";
};

const parseSingleDimension = (rawValue, defaultUnit) => {
    if (!rawValue) return null;
    const value = rawValue.trim();
    if (!value) return null;
    if (value.toLowerCase() === "auto") return "auto";
    const match = value.match(/^(\d+(?:\.\d+)?)(px|%|em|rem|ch|vh|vw)?$/i);
    if (!match) return null;
    const number = match[1];
    const unit = match[2] || defaultUnit;
    return `${number}${unit}`;
};

const splitMultiValue = (value) =>
    String(value || "")
        .split(/[,|&+]/g)
        .map((item) => item.trim())
        .filter(Boolean);

const toggleMultiValue = (currentValue, option, max) => {
    const normalizedOption = String(option || "").trim();
    if (!normalizedOption) return currentValue || "";
    const current = splitMultiValue(currentValue);
    const existsIndex = current.findIndex(
        (item) => item.toLowerCase() === normalizedOption.toLowerCase()
    );

    if (existsIndex >= 0) {
        const next = current.filter((_, idx) => idx !== existsIndex);
        return next.join(", ");
    }

    if (current.length >= max) {
        return current.join(", ");
    }

    return [...current, normalizedOption].join(", ");
};

const inputTypes = new Set([
    "input",
    "short",
    "shortanswer",
    "note",
    "sentence",
    "sentencecompletion",
    "table",
    "tablecompletion",
    "diagram",
    "diagramlabel",
    "flow",
    "flowchart",
    "summary",
    "summarycompletion",
]);

const textareaTypes = new Set(["textarea", "long", "longanswer", "paragraph"]);

const parseToken = (rawToken, precedingText = "") => {
    const [rawType, rawOptions] = rawToken.split(/:(.*)/s);
    const type = normalizeTokenType(rawType);
    const extendedToken = parseExtendedQuestionToken(
        rawToken,
        DEFAULT_MC_OPTIONS
    );
    if (extendedToken) return extendedToken;

    if (textareaTypes.has(type)) {
        return {
            kind: "textarea",
            width: parseSingleDimension(rawOptions, "ch"),
        };
    }

    if (inputTypes.has(type)) {
        return {
            kind: "input",
            width: parseSingleDimension(rawOptions, "ch"),
            ...parseWordLimit(rawOptions, precedingText),
        };
    }

    if (
        type === "multi" ||
        type === "multi2" ||
        type === "choose2" ||
        type === "twoselect"
    ) {
        return {
            kind: "multi",
            options: parseOptions(rawOptions, DEFAULT_MC_OPTIONS),
            max: 2,
        };
    }

    if (type === "checkbox") {
        const { max, options } = parseCheckboxOptions(
            rawOptions,
            DEFAULT_MC_OPTIONS,
            2
        );
        return {
            kind: "multi",
            options,
            max,
        };
    }

    if (type === "select") {
        return {
            kind: "select",
            options: parseOptions(rawOptions, TFNG_OPTIONS),
        };
    }

    if (
        type === "tfng" ||
        type === "truefalse" ||
        type === "truefalsenotgiven"
    ) {
        return { kind: "select", options: TFNG_OPTIONS };
    }

    if (
        type === "yn" ||
        type === "ynng" ||
        type === "yesno" ||
        type === "yesnonotgiven"
    ) {
        return { kind: "select", options: YNNG_OPTIONS };
    }

    if (
        type === "mcq"
    ) {
        return { kind: "radio", ...parseMcqOptions(rawOptions) };
    }

    if (
        type === "radio" ||
        type === "redio" ||
        type === "mc" ||
        type === "multiplechoice"
    ) {
        return {
            kind: "radio",
            options: parseOptions(rawOptions, DEFAULT_MC_OPTIONS),
        };
    }

    return null;
};

const getQuestionDefs = (html) => {
    const regex = new RegExp(MARKER_REGEX);
    const defs = [];
    let match;

    while ((match = regex.exec(html))) {
        const parsed = parseToken(match[1]);
        if (!parsed || parsed.countQuestion === false) continue;

        defs.push({
            type:
                parsed.kind === "input" || parsed.kind === "textarea"
                    ? "text"
                    : parsed.kind === "multi"
                        ? "multi"
                        : "select",
        });
    }

    return defs;
};

function ListeningTest() {
    const { id } = useParams();
    const location = useLocation();
    const navigate = useNavigate();
    const query = new URLSearchParams(location.search);
    const isMockExam = query.get("mockExam") === "1";
    const mode = query.get("mode") === "resolving" ? "resolving" : "solving";
    const solvingAttemptId = query.get("solvingAttemptId");
    const homeworkId = query.get("homeworkId") || "";
    const token = localStorage.getItem("token");
    const [test, setTest] = useState(null);
    const [parts, setParts] = useState([]);
    const [activePart, setActivePart] = useState(0);
    const [activeQuestion, setActiveQuestion] = useState(0);
    const [reviewFlags, setReviewFlags] = useState([]);
    const [userAnswers, setUserAnswers] = useState([]);
    const [results, setResults] = useState(null);
    const [scoreSummary, setScoreSummary] = useState(null);
    const [isResultModalOpen, setIsResultModalOpen] = useState(false);
    const [savingScore, setSavingScore] = useState(false);
    const [scoreSaveError, setScoreSaveError] = useState("");
    const [showResolvingPrompt, setShowResolvingPrompt] = useState(false);
    const [savedResultId, setSavedResultId] = useState(null);
    const [comparison, setComparison] = useState(null);
    const startedAtRef = useRef(new Date());
    const [error, setError] = useState(null);
    const [audioLoadError, setAudioLoadError] = useState("");
    const audioRef = useRef(null);
    const audioFailedRef = useRef(false);
    const audioPendingStartRef = useRef(false);
    const testWrapperRef = useRef(null);
    const lastAudioTimeRef = useRef(0);
    const [secondsLeft, setSecondsLeft] = useState(1800);
    const [readSeconds, setReadSeconds] = useState(30);
    const [reviewSeconds, setReviewSeconds] = useState(120);
    const [listeningStage, setListeningStage] = useState("reading");
    const [playedParts, setPlayedParts] = useState([]);
    const [unlockedPart, setUnlockedPart] = useState(0);
    const [testHidden, setTestHidden] = useState(false);
    const [fontSize, setFontSize] = useState("m");
    const [background, setBackground] = useState("white");
    const [mobilePane, setMobilePane] = useState("questions");
    const [isFullscreen, setIsFullscreen] = useState(false);
    const isSubmittingRef = useRef(false);
    const [listeningHighlights, setListeningHighlights] = useState([]);
    const mockExamLoadedRef = useRef(false);
    const [highlightMenu, setHighlightMenu] = useState({
        visible: false,
        top: 0,
        left: 0,
        target: null,
    });
    const transcriptWrapRef = useRef(null);
    const transcriptContentRef = useRef(null);
    const questionsWrapRef = useRef(null);
    const questionsContentRef = useRef(null);
    const selectionOffsetsRef = useRef(null);
    const selectionTargetRef = useRef(null);

    useEffect(() => {
        const fetchTest = async () => {
            mockExamLoadedRef.current = false;
            try {
                const res = await axios.get(
                    isMockExam ? "/mock-exam/section/listening" : `/testl/info/${id}`,
                    {
                    headers: token ? { Authorization: `Bearer ${token}` } : {}
                    }
                );
                if (!res.data) {
                    setError("Test ma'lumotlari topilmadi.");
                    return;
                }

                const sectionData = isMockExam ? res.data : null;
                const testData = isMockExam ? res.data.test : res.data;
                if (!testData) throw new Error("The Listening test could not be loaded.");
                setTest(testData);
                const incomingParts =
                    Array.isArray(testData.parts) && testData.parts.length
                        ? testData.parts
                        : [
                              {
                                  partNumber: 1,
                                  transcript: testData.transcript || "",
                                  testText: testData.testText || "",
                                  questions: testData.questions || [],
                                  imageUrl: testData.imageUrl || null,
                                  audioUrl: testData.audioUrl || null,
                              },
                          ];

                setParts(incomingParts);
                setActivePart(0);
                setActiveQuestion(0);
                setListeningHighlights(
                    incomingParts.map(() => ({ transcript: [], questions: [] }))
                );
                setResults(null);
                setScoreSummary(null);
                setIsResultModalOpen(false);
                setShowResolvingPrompt(false);
                startedAtRef.current = new Date(sectionData?.startedAt || Date.now());

                const answers = incomingParts.map((part) => {
                    const defs = part.testText ? getQuestionDefs(part.testText) : [];
                    const length = defs.length || (part.questions || []).length;
                    return Array(length).fill("");
                });
                let draft = null;
                if (!isMockExam && mode === "solving") {
                    try {
                        draft = JSON.parse(localStorage.getItem(`ielts-listening-draft:${id}`) || "null");
                    } catch (draftError) {
                        console.warn("Listening draft could not be restored.", draftError);
                    }
                }
                setUserAnswers(
                    isMockExam && Array.isArray(sectionData?.answers)
                        ? answers.map((empty, partIndex) =>
                              empty.map((_, questionIndex) =>
                                  sectionData.answers?.[partIndex]?.[questionIndex] || ""
                              )
                          )
                        : answers.map((empty, partIndex) =>
                              Array.isArray(draft?.answers?.[partIndex])
                                  ? empty.map((_, questionIndex) => draft.answers[partIndex][questionIndex] || "")
                                  : empty
                          )
                );
                setReviewFlags(answers.map((empty, partIndex) =>
                    empty.map((_, questionIndex) => Boolean(draft?.reviewFlags?.[partIndex]?.[questionIndex]))
                ));
                if (Array.isArray(draft?.listeningHighlights)) {
                    setListeningHighlights(incomingParts.map((_, partIndex) =>
                        draft.listeningHighlights[partIndex] || { transcript: [], questions: [] }
                    ));
                }
                const restoredPlayedParts = incomingParts.map((_, partIndex) =>
                    Boolean(draft?.playedParts?.[partIndex])
                );
                const restoredActivePart = Number.isInteger(draft?.activePart)
                    ? Math.min(Math.max(draft.activePart, 0), incomingParts.length - 1)
                    : 0;
                setActivePart(restoredActivePart);
                setActiveQuestion(Number.isInteger(draft?.activeQuestion) ? draft.activeQuestion : 0);
                setPlayedParts(restoredPlayedParts);
                setUnlockedPart(
                    Math.min(
                        incomingParts.length - 1,
                        Math.max(Number.isInteger(draft?.unlockedPart) ? draft.unlockedPart : 0,
                            draft?.listeningStage === "audio" ? restoredActivePart + 1 : 0)
                    )
                );
                setSecondsLeft(
                    isMockExam
                        ? sectionData.remainingSeconds
                        : Number.isInteger(draft?.secondsLeft) && draft.secondsLeft > 0
                            ? draft.secondsLeft
                            : 1800
                );
                setReadSeconds(mode === "resolving" ? 0 : 30);
                setReviewSeconds(Number.isInteger(draft?.reviewSeconds) ? draft.reviewSeconds : 120);
                const restoredStage = draft?.listeningStage === "audio"
                    ? (restoredActivePart === incomingParts.length - 1 ? "review" : "between")
                    : ["reading", "ready", "between", "review"].includes(draft?.listeningStage)
                        ? draft.listeningStage
                        : "reading";
                setListeningStage(mode === "resolving" ? "ready" : restoredStage);
                setFontSize(["s", "m", "l"].includes(draft?.fontSize) ? draft.fontSize : "m");
                setBackground(["white", "yellow", "dark"].includes(draft?.background) ? draft.background : "white");
                mockExamLoadedRef.current = true;
            } catch (err) {
                console.error("Test yuklashda xatolik:", err);
                if (isMockExam && err.response?.status === 403) {
                    navigate("/mock-exam", { replace: true });
                    return;
                }
                setError("Test yuklashda xatolik yuz berdi.");
            }
        };
        fetchTest();
    }, [id, token, mode, isMockExam, navigate]);

    useEffect(() => {
        if (!isMockExam || !mockExamLoadedRef.current || !userAnswers.length) return undefined;
        const timer = window.setTimeout(() => {
            axios.put("/mock-exam/section/listening/progress", { answers: userAnswers })
                .catch((requestError) => {
                    if (requestError.response?.status === 409 || requestError.response?.status === 403) {
                        navigate("/mock-exam", { replace: true });
                    } else {
                        setScoreSaveError(
                            requestError.response?.data?.message ||
                                "Your Listening answers could not be saved."
                        );
                    }
                });
        }, 350);
        return () => window.clearTimeout(timer);
    }, [isMockExam, navigate, userAnswers]);

    useEffect(() => {
        if (!test || mode !== "solving" || !userAnswers.length) return;
        localStorage.setItem(
            `ielts-listening-draft:${id}`,
            JSON.stringify({
                answers: userAnswers,
                reviewFlags,
                secondsLeft,
                reviewSeconds,
                listeningHighlights,
                playedParts,
                activePart,
                activeQuestion,
                unlockedPart,
                listeningStage,
                fontSize,
                background,
            })
        );
    }, [test, id, mode, userAnswers, reviewFlags, secondsLeft, reviewSeconds, listeningHighlights, playedParts, activePart, activeQuestion, unlockedPart, listeningStage, fontSize, background]);

    useEffect(() => {
        const transcript = transcriptContentRef.current;
        const questions = questionsContentRef.current;
        const partHighlights = listeningHighlights[activePart] || {};

        [transcript, questions].forEach(removeAllHighlights);
        [
            [transcript, partHighlights.transcript || []],
            [questions, partHighlights.questions || []],
        ].forEach(([container, highlights]) => {
            if (!container) return;
            highlights.forEach(({ start, end, className, note }) => {
                const range = createRangeFromOffsets(container, { start, end });
                if (range) wrapRangeInClass(container, range, className, note);
            });
        });
    }, [activePart, listeningHighlights, parts, userAnswers]);

    useEffect(() => {
        setHighlightMenu((previous) =>
            previous.visible
                ? { ...previous, visible: false, target: null }
                : previous
        );
        selectionOffsetsRef.current = null;
        selectionTargetRef.current = null;
    }, [activePart]);

    useEffect(() => {
        const handleDocumentMouseDown = (event) => {
            if (
                transcriptWrapRef.current?.contains(event.target) ||
                questionsWrapRef.current?.contains(event.target)
            ) {
                return;
            }
            setHighlightMenu((previous) =>
                previous.visible
                    ? { ...previous, visible: false, target: null }
                    : previous
            );
            selectionOffsetsRef.current = null;
            selectionTargetRef.current = null;
        };

        document.addEventListener("mousedown", handleDocumentMouseDown);
        return () => document.removeEventListener("mousedown", handleDocumentMouseDown);
    }, []);

    const handleChange = (val, index) => {
        setUserAnswers((prev) => {
            const next = prev.map((answers) => [...answers]);
            if (!next[activePart]) next[activePart] = [];
            next[activePart][index] = val;
            return next;
        });
    };

    const questionCounts = useMemo(
        () => parts.map((part) =>
            getQuestionDefs(part.testText || "").length || part.questions?.length || 0
        ),
        [parts]
    );
    const questionOffsets = useMemo(() => {
        let total = 0;
        return questionCounts.map((count) => {
            const offset = total;
            total += count;
            return offset;
        });
    }, [questionCounts]);

    const toggleReviewFlag = (partIndex, questionIndex) => {
        setReviewFlags((previous) => {
            const next = previous.map((flags) => [...flags]);
            if (!next[partIndex]) next[partIndex] = [];
            next[partIndex][questionIndex] = !next[partIndex][questionIndex];
            return next;
        });
    };

    const navigateToQuestion = (partIndex, questionIndex) => {
        if (partIndex > unlockedPart || (listeningStage === "audio" && partIndex !== activePart)) return;
        const isReviewing = listeningStage === "review";
        setActivePart(partIndex);
        setActiveQuestion(questionIndex);
        if (partIndex !== activePart && !isReviewing) {
            setListeningStage(playedParts[partIndex] ? "between" : "reading");
            if (!playedParts[partIndex]) setReadSeconds(30);
        }
    };

    const moveQuestion = (direction) => {
        let nextPart = activePart;
        let nextQuestion = activeQuestion + direction;
        if (nextQuestion < 0 && activePart > 0) {
            nextPart -= 1;
            nextQuestion = (questionCounts[nextPart] || 1) - 1;
        } else if (nextQuestion >= (questionCounts[activePart] || 0) && activePart < questionCounts.length - 1) {
            nextPart += 1;
            nextQuestion = 0;
        }
        if (nextQuestion >= 0 && nextQuestion < (questionCounts[nextPart] || 0)) {
            navigateToQuestion(nextPart, nextQuestion);
        }
    };

    const selectPart = (partIndex) => {
        if (partIndex > unlockedPart || listeningStage === "audio") return;
        setActivePart(partIndex);
        setActiveQuestion(0);
        if (listeningStage === "review") {
            return;
        }
        if (playedParts[partIndex]) {
            setListeningStage("between");
        } else {
            setReadSeconds(30);
            setListeningStage("reading");
        }
    };

    const handleAudioLoadError = () => {
        audioFailedRef.current = true;
        setAudioLoadError("Listening audio could not be loaded. Check your connection and try again.");
        if (audioPendingStartRef.current) {
            audioPendingStartRef.current = false;
            setPlayedParts((previous) =>
                previous.map((played, index) => index === activePart ? false : played)
            );
        }
        setListeningStage((stage) => stage === "audio" ? "ready" : stage);
    };

    const retryAudioLoad = () => {
        const audio = audioRef.current;
        if (!audio || playedParts[activePart]) return;
        audioFailedRef.current = false;
        audio.pause();
        audio.currentTime = 0;
        audio.load();
    };

    const startCurrentAudio = async () => {
        if (
            !audioRef.current ||
            listeningStage !== "ready" ||
            playedParts[activePart] ||
            audioLoadError
        ) return;
        audioFailedRef.current = false;
        audioPendingStartRef.current = true;
        setPlayedParts((previous) => previous.map((played, index) => index === activePart || played));
        setListeningStage("audio");
        lastAudioTimeRef.current = 0;
        try {
            await audioRef.current.play();
        } catch {
            audioPendingStartRef.current = false;
            setPlayedParts((previous) => previous.map((played, index) => index === activePart ? false : played));
            setListeningStage("ready");
            setAudioLoadError("Listening audio could not be started. Check your connection and retry.");
        }
    };

    const handlePartAudioEnded = () => {
        setPlayedParts((previous) => previous.map((played, index) => index === activePart || played));
        if (activePart === parts.length - 1) {
            setListeningStage("review");
            setReviewSeconds(120);
        } else {
            setListeningStage("between");
            setUnlockedPart((current) => Math.max(current, activePart + 1));
        }
    };

    const continueToNextPart = () => {
        if (activePart >= parts.length - 1) return;
        const nextPart = activePart + 1;
        setActivePart(nextPart);
        setActiveQuestion(0);
        setReadSeconds(30);
        setListeningStage("reading");
    };

    const formatCountdown = (seconds) =>
        `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

    const handleSubmit = useCallback(async () => {
        if (!test || results) return;
        if (isSubmittingRef.current) return;
        isSubmittingRef.current = true;

        if (audioRef.current) {
            audioRef.current.pause();
        }
        let resultSaved = false;
        setScoreSummary(null);
        setScoreSaveError("");
        try {
            setSavingScore(true);
            if (isMockExam) {
                await axios.post("/mock-exam/section/listening/submit", {
                    answers: userAnswers
                });
                navigate("/mock-exam", { replace: true });
                return;
            }
            const attemptKey = createAttemptKey("listening", test._id);
            const response = await axios.post(
                "/scorel/add",
                {
                    listeningId: test._id,
                    homeworkId: homeworkId || undefined,
                    attemptKey,
                    mode,
                    solvingAttemptId: mode === "resolving" ? solvingAttemptId : undefined,
                    startedAt: startedAtRef.current.toISOString(),
                    completedAt: new Date().toISOString(),
                    timeSpent: Math.round((Date.now() - startedAtRef.current.getTime()) / 1000),
                    answers: userAnswers
                },
                { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } }
            );
            const savedId = response.data?.result?._id;
            const savedListening = response.data?.result?.listening;
            if (!savedListening) throw new Error("The server did not return the saved Listening result.");
            resultSaved = true;
            let questionNumber = 0;
            const correctQuestionNumbers = new Set(
                (savedListening.correctAnswers || []).map((item) => item.questionNumber)
            );
            const serverResults = parts.map((part) => {
                const tokenCount =
                    String(part.testText || "").match(/\[\[[^\]]+\]\]/g)?.length || 0;
                const count = tokenCount || part.questions?.length || 0;
                return Array.from({ length: count }, () => {
                    questionNumber += 1;
                    return correctQuestionNumbers.has(questionNumber);
                });
            });
            setResults(serverResults);
            setScoreSummary({
                totalCorrect: savedListening.rawScore,
                totalQuestions: savedListening.rawTotal,
                partTotals: savedListening.sectionScores,
                academicBand: savedListening.academicBand,
                generalBand: savedListening.generalBand,
                correctAnswers: savedListening.correctAnswers || [],
                wrongAnswers: savedListening.wrongAnswers || []
            });
            setSavedResultId(savedId || null);
            if (mode === "resolving" && savedId) {
                const comparisonResponse = await axios.get(`/results/compare/${savedId}`, {
                    headers: { Authorization: `Bearer ${localStorage.getItem("token")}` }
                });
                setComparison(comparisonResponse.data);
                setIsResultModalOpen(true);
            }
            if (mode === "solving" && savedId) setShowResolvingPrompt(true);
            console.log("Score saqlandi ✅");
        } catch (err) {
            console.error("Score saqlashda xato:", err.response?.data || err);
            if (!resultSaved) {
                setResults(null);
                setScoreSummary(null);
                setScoreSaveError(
                    err.response?.data?.message ||
                    err.message ||
                    "The score could not be saved. Please try again."
                );
            }
        } finally {
            isSubmittingRef.current = false;
            setSavingScore(false);
        }
    }, [test, parts, userAnswers, results, mode, solvingAttemptId, homeworkId, isMockExam, navigate]);

    useAutoSubmitAtZero(
        secondsLeft,
        mode !== "resolving" && !results && !savingScore,
        handleSubmit
    );
    useAutoSubmitAtZero(
        reviewSeconds,
        listeningStage === "review" && mode !== "resolving" && !results && !savingScore,
        handleSubmit
    );

    useEffect(() => {
        if (mode === "resolving" || results || !test) return undefined;
        const timer = window.setInterval(() => {
            setSecondsLeft((seconds) => Math.max(0, seconds - 1));
        }, 1000);
        return () => window.clearInterval(timer);
    }, [mode, results, test]);

    useEffect(() => {
        if (!test || listeningStage !== "reading" || readSeconds <= 0) return undefined;
        const timer = window.setInterval(() => {
            setReadSeconds((seconds) => Math.max(0, seconds - 1));
        }, 1000);
        return () => window.clearInterval(timer);
    }, [test, listeningStage, readSeconds]);

    useEffect(() => {
        if (listeningStage === "reading" && readSeconds === 0) {
            setListeningStage("ready");
        }
    }, [listeningStage, readSeconds]);

    useEffect(() => {
        if (listeningStage !== "review" || reviewSeconds <= 0) return undefined;
        const timer = window.setInterval(() => {
            setReviewSeconds((seconds) => Math.max(0, seconds - 1));
        }, 1000);
        return () => window.clearInterval(timer);
    }, [listeningStage, reviewSeconds]);

    useEffect(() => {
        const handleFullscreenChange = () => {
            setIsFullscreen(document.fullscreenElement === testWrapperRef.current);
        };
        document.addEventListener("fullscreenchange", handleFullscreenChange);
        return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
    }, []);

    useEffect(() => {
        if (activePart < 0 || !questionsContentRef.current) return;
        const target = questionsContentRef.current.querySelector(
            `[data-question-index="${activeQuestion}"]`
        );
        if (target) {
            target.scrollIntoView({ behavior: "smooth", block: "center" });
            target.querySelector("input, select, textarea")?.focus({ preventScroll: true });
        }
    }, [activePart, activeQuestion]);

    const hideHighlightMenu = () => {
        setHighlightMenu((previous) =>
            previous.visible
                ? { ...previous, visible: false, target: null }
                : previous
        );
    };

    const handleListeningSelection = () => {
        const selection = window.getSelection();
        if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
            hideHighlightMenu();
            selectionOffsetsRef.current = null;
            selectionTargetRef.current = null;
            return;
        }

        const range = selection.getRangeAt(0);
        const targets = [
            {
                name: "transcript",
                content: transcriptContentRef.current,
                wrap: transcriptWrapRef.current,
            },
            {
                name: "questions",
                content: questionsContentRef.current,
                wrap: questionsWrapRef.current,
            },
        ];
        const target = targets.find(
            ({ content }) =>
                content && content.contains(range.commonAncestorContainer)
        );

        if (!target) {
            hideHighlightMenu();
            selectionOffsetsRef.current = null;
            selectionTargetRef.current = null;
            return;
        }

        const preRange = document.createRange();
        preRange.selectNodeContents(target.content);
        preRange.setEnd(range.startContainer, range.startOffset);
        const start = getFilteredTextLength(target.content, preRange);
        const end = start + getFilteredTextLength(target.content, range);
        if (start === end) {
            hideHighlightMenu();
            selectionOffsetsRef.current = null;
            selectionTargetRef.current = null;
            return;
        }

        selectionOffsetsRef.current = { start, end };
        selectionTargetRef.current = target.name;

        const selectionRect = range.getBoundingClientRect();
        const wrapRect = target.wrap.getBoundingClientRect();
        setHighlightMenu({
            visible: true,
            top: Math.max(
                selectionRect.top - wrapRect.top + target.wrap.scrollTop - 10,
                48
            ),
            left: Math.max(
                selectionRect.left -
                    wrapRect.left +
                    target.wrap.scrollLeft +
                    selectionRect.width / 2,
                8
            ),
            target: target.name,
        });
    };

    const applyListeningHighlight = (className, note = "") => {
        const target = selectionTargetRef.current;
        const offsets = selectionOffsetsRef.current;
        if (!target || !offsets) return;

        setListeningHighlights((previous) => {
            const next = [...previous];
            const partHighlights = {
                ...(next[activePart] || { transcript: [], questions: [] }),
            };
            const current = partHighlights[target] || [];
            const remaining = current.filter(
                (item) => item.end <= offsets.start || item.start >= offsets.end
            );
            if (className) remaining.push({ ...offsets, className, note });
            partHighlights[target] = remaining;
            next[activePart] = partHighlights;
            return next;
        });

        hideHighlightMenu();
        selectionOffsetsRef.current = null;
        selectionTargetRef.current = null;
        window.getSelection()?.removeAllRanges();
    };

    const renderHighlightToolbar = () => (
        <HighlightPopover
            top={highlightMenu.top}
            left={highlightMenu.left}
            onHighlight={(className) => applyListeningHighlight(className)}
            onAddNote={() => {
                const note = window.prompt("Add a note for this selection:");
                if (note?.trim()) applyListeningHighlight("highlight-note", note.trim());
            }}
            onClear={() => applyListeningHighlight("")}
            onMouseDown={(event) => {
                event.preventDefault();
                event.stopPropagation();
            }}
        />
    );

    const renderQuestionHTML = (part, partIndex) => {
        const answers = userAnswers[partIndex] || [];
        const partResults = results?.[partIndex] || [];
        const correctAnswers = part?.questions || [];

        const renderFeedback = (currentIndex) => {
            if (!results) return null;
            return partResults[currentIndex] ? (
                <span className="correct">✅</span>
            ) : (
                <span className="wrong">
                    ❌ To‘g‘ri: <b>{correctAnswers[currentIndex]?.value}</b>
                </span>
            );
        };

        const renderTokenElement = (parsed, currentIndex, key) => {
            const questionNumber = (questionOffsets[partIndex] || 0) + currentIndex + 1;
            if (parsed.kind === "input") {
                return (
                    <span key={key} className="answer-inline question-completion-gap">
                        {formatWordLimit(parsed) ? (
                            <small className="question-word-limit">
                                {formatWordLimit(parsed)}
                            </small>
                        ) : null}
                        <input
                            type="text"
                            aria-label={`Answer for question ${questionNumber}`}
                            style={parsed.width ? { width: parsed.width } : undefined}
                            value={answers[currentIndex] || ""}
                            onChange={(e) => handleChange(e.target.value, currentIndex)}
                            disabled={!!results}
                        />
                        {renderFeedback(currentIndex)}
                    </span>
                );
            }

            if (parsed.kind === "textarea") {
                return (
                    <span key={key} className="answer-inline">
                        <textarea
                            rows={3}
                            aria-label={`Answer for question ${questionNumber}`}
                            style={parsed.width ? { width: parsed.width } : undefined}
                            value={answers[currentIndex] || ""}
                            onChange={(e) => handleChange(e.target.value, currentIndex)}
                            disabled={!!results}
                        />
                        {renderFeedback(currentIndex)}
                    </span>
                );
            }

            if (parsed.kind === "select") {
                const disabledOptions = parsed.reusable === false
                    ? getDisabledMatchingOptions({
                        html: part?.testText || "",
                        parseToken,
                        answers,
                        currentIndex,
                        matchingGroupKey: parsed.matchingGroupKey,
                    })
                    : [];
                return (
                    <span key={key} className="answer-inline">
                        <select
                            aria-label={`Answer for question ${questionNumber}`}
                            value={answers[currentIndex] || ""}
                            onChange={(e) => handleChange(e.target.value, currentIndex)}
                            disabled={!!results}
                        >
                            {parsed.includeEmpty !== false && <option value=""></option>}
                            {parsed.options.map((opt, optIndex) => (
                                <option
                                    key={`select-${currentIndex}-${optIndex}`}
                                    value={opt}
                                    disabled={disabledOptions.some(
                                        (used) => used.toLowerCase() === opt.toLowerCase()
                                    )}
                                >
                                    {opt}
                                </option>
                            ))}
                        </select>
                        {renderFeedback(currentIndex)}
                    </span>
                );
            }

            if (parsed.kind === "example") {
                return (
                    <span key={key} className="answer-inline matching-example">
                        Example
                        <select value={parsed.exampleValue} disabled>
                            {parsed.options.map((option) => (
                                <option key={option} value={option}>{option}</option>
                            ))}
                        </select>
                    </span>
                );
            }

            if (parsed.kind === "multi") {
                const selected = splitMultiValue(answers[currentIndex]);
                return (
                    <span key={key} className="answer-inline">
                        {parsed.options.map((opt, optIndex) => {
                            const checked = selected.some(
                                (item) => item.toLowerCase() === opt.toLowerCase()
                            );
                            return (
                                <label key={`multi-${partIndex}-${currentIndex}-${optIndex}`}>
                                    <input
                                        type="checkbox"
                                        aria-label={`Question ${questionNumber}, option ${opt}`}
                                        checked={checked}
                                        onChange={() => {
                                            const nextValue = toggleMultiValue(
                                                answers[currentIndex],
                                                opt,
                                                parsed.max || 2
                                            );
                                            handleChange(nextValue, currentIndex);
                                        }}
                                        disabled={!!results}
                                    />
                                    {opt}
                                </label>
                            );
                        })}
                        {renderFeedback(currentIndex)}
                    </span>
                );
            }

            if (parsed.kind === "radio") {
                return (
                    parsed.optionTexts ? (
                        <span key={key} className="answer-inline mcq-options">
                            {parsed.options.map((opt, optIndex) => (
                                <label
                                    key={`radio-${partIndex}-${currentIndex}-${optIndex}`}
                                    className="mcq-option"
                                >
                                    <input
                                        type="radio"
                                        name={`radio-${partIndex}-${currentIndex}`}
                                        value={opt}
                                        aria-label={`Question ${questionNumber}, option ${opt}`}
                                        checked={answers[currentIndex] === opt}
                                        onChange={(e) =>
                                            handleChange(e.target.value, currentIndex)
                                        }
                                        disabled={!!results}
                                    />
                                    <b className="mcq-letter">{opt}</b>
                                    <span className="mcq-text">
                                        {parsed.optionTexts[optIndex]}
                                    </span>
                                </label>
                            ))}
                            {renderFeedback(currentIndex)}
                        </span>
                    ) : (
                        <span key={key} className="answer-inline">
                            {parsed.options.map((opt, optIndex) => (
                                <label key={`radio-${partIndex}-${currentIndex}-${optIndex}`}>
                                    <input
                                        type="radio"
                                        name={`radio-${partIndex}-${currentIndex}`}
                                        value={opt}
                                        aria-label={`Question ${questionNumber}, option ${opt}`}
                                        checked={answers[currentIndex] === opt}
                                        onChange={(e) => handleChange(e.target.value, currentIndex)}
                                        disabled={!!results}
                                    />
                                    {opt}
                                </label>
                            ))}
                            {renderFeedback(currentIndex)}
                        </span>
                    )
                );
            }

            return null;
        };

        return renderHtmlWithQuestionTokens({
            html: part?.testText || "",
            parseToken,
            rootKey: `listening-${partIndex}`,
            renderToken: ({ parsed, currentIndex, key }) => (
                <span
                    key={key}
                    className={activeQuestion === currentIndex ? "listening-question-anchor is-current" : "listening-question-anchor"}
                    data-question-index={currentIndex}
                    aria-label={`Question ${(questionOffsets[partIndex] || 0) + currentIndex + 1}`}
                >
                    {renderTokenElement(parsed, currentIndex, `answer-${key}`)}
                </span>
            ),
        });
    };

    const activePartData = parts[activePart];
    const hasTextQuestions = !!activePartData?.testText?.trim();
    const partImageUrl = activePartData?.imageUrl || test?.imageUrl;
    const partQuestions = activePartData?.questions || [];
    const partAnswers = userAnswers[activePart] || [];
    const partResults = results?.[activePart] || [];
    const audioUrl = activePartData?.audioUrl || test?.audioUrl;
    const audioPath = activePartData?.audioPath || test?.audioPath;
    const audioSrc = resolveListeningAudioURL({
        audioUrl,
        audioPath,
        testId: test?._id || id,
        partIndex: activePart
    });
    const audioMimeHint = audioUrl || audioPath || audioSrc;
    const totalAudioLabel = mode === "resolving"
        ? "No Time Limit"
        : formatCountdown(secondsLeft);
    const completedResult = useMemo(() => {
        if (!scoreSummary || !test) return null;

        return {
            moduleType: "Listening",
            mode,
            testName: test.title || "Listening Test",
            createdAt: new Date().toISOString(),
            listening: {
                sectionScores: scoreSummary.partTotals.map((part, index) => ({
                    label: `Section ${index + 1}`,
                    correct: part.correct,
                    total: part.total
                })),
                rawScore: scoreSummary.totalCorrect,
                rawTotal: scoreSummary.totalQuestions,
                academicBand: scoreSummary.academicBand,
                generalBand: scoreSummary.generalBand,
                correctAnswers: scoreSummary.correctAnswers || [],
                wrongAnswers: scoreSummary.wrongAnswers || []
            }
        };
    }, [scoreSummary, test, mode]);

    useEffect(() => {
        if (!audioRef.current) return;
        const audio = audioRef.current;

        return () => {
            audioPendingStartRef.current = false;
            audio.pause();
            audio.currentTime = 0;
        };
    }, [activePart, audioSrc, test]);

    if (error) return <p style={{ color: "var(--u-danger)" }}>{error}</p>;
    if (!test) return <p>Loading test...</p>;

    return (
        <div
            className={`listeningform test-font-${fontSize} test-background-${background}${testHidden ? " is-hidden" : ""}`}
            ref={testWrapperRef}
        >
            <header>
                <div className="listening-header-left">
                    <h1>{test.title || "Listening Test"}</h1>
                    <span className="listening-time">
                        {mode === "resolving" ? "Resolving Mode · " : `Time remaining: ${totalAudioLabel}`}
                    </span>
                </div>
                <div className="listening-header-controls">
                    <TestSettings
                        fontSize={fontSize}
                        setFontSize={setFontSize}
                        background={background}
                        setBackground={setBackground}
                    />
                    <button
                        type="button"
                        className="listening-test-button"
                        onClick={() => setTestHidden((hidden) => !hidden)}
                    >
                        {testHidden ? "Resume test" : "Hide"}
                    </button>
                    <button
                        type="button"
                        className="listening-test-button"
                        onClick={async () => {
                            try {
                                if (document.fullscreenElement) await document.exitFullscreen();
                                else await testWrapperRef.current?.requestFullscreen?.();
                            } catch (fullscreenError) {
                                setScoreSaveError(fullscreenError.message || "Fullscreen is unavailable.");
                            }
                        }}
                        aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
                    >
                        {isFullscreen ? "Exit full screen" : "Full screen"}
                    </button>
                    {!isMockExam ? (
                        <Link to="/listening" className="menu-item">
                            All IELTS Listening Tests
                        </Link>
                    ) : null}
                </div>
            </header>

            {parts.length > 1 && (
                <div className="listening-part-tabs">
                    {parts.map((_, i) => (
                        <button
                            key={`part-tab-${i}`}
                            type="button"
                            className={activePart === i ? "active" : ""}
                            onClick={() => selectPart(i)}
                            disabled={i > unlockedPart || listeningStage === "audio"}
                            aria-current={activePart === i ? "step" : undefined}
                        >
                            Part {i + 1}
                        </button>
                    ))}
                </div>
            )}

            <div className="media-section">
                <div className="listening-audio-stage" aria-live="polite">
                    <audio
                        key={`${activePart}-${audioSrc || "no-audio"}`}
                        ref={audioRef}
                        controls={false}
                        preload="auto"
                        onPlay={() => {
                            if (audioFailedRef.current) {
                                audioRef.current?.pause();
                                return;
                            }
                            audioPendingStartRef.current = false;
                            setAudioLoadError("");
                            setPlayedParts((previous) => previous.map((played, index) => index === activePart || played));
                            setListeningStage("audio");
                        }}
                        onCanPlay={() => {
                            audioFailedRef.current = false;
                            setAudioLoadError("");
                        }}
                        onError={handleAudioLoadError}
                        onTimeUpdate={(event) => {
                            lastAudioTimeRef.current = event.currentTarget.currentTime;
                        }}
                        onSeeking={(event) => {
                            if (Math.abs(event.currentTarget.currentTime - lastAudioTimeRef.current) > 0.25) {
                                event.currentTarget.currentTime = lastAudioTimeRef.current;
                            }
                        }}
                        onPause={(event) => {
                            if (
                                audioRef.current === event.currentTarget &&
                                !audioFailedRef.current &&
                                listeningStage === "audio" &&
                                !isSubmittingRef.current &&
                                !audioRef.current?.ended
                            ) {
                                audioRef.current?.play().catch(() => {
                                    audioFailedRef.current = true;
                                    setAudioLoadError("Listening audio could not be resumed. Check your connection.");
                                    setListeningStage("ready");
                                });
                            }
                        }}
                        onEnded={handlePartAudioEnded}
                    >
                        <source
                            src={audioSrc || undefined}
                            type={getAudioMime(audioMimeHint)}
                        />
                        Sizning brauzeringiz audio qo‘llab-quvvatlamaydi.
                    </audio>
                    {audioLoadError ? (
                        <div className="listening-audio-error" role="alert">
                            <span>{audioLoadError}</span>
                            <button
                                className="listening-test-button"
                                type="button"
                                onClick={retryAudioLoad}
                                disabled={playedParts[activePart]}
                            >
                                Retry loading audio
                            </button>
                        </div>
                    ) : null}
                    {listeningStage === "reading" ? (
                        <p role="status">Read the questions for Part {activePart + 1}. Audio starts in {readSeconds} seconds.</p>
                    ) : null}
                    {listeningStage === "ready" ? (
                        <button
                            className="listening-test-button listening-test-button--primary"
                            type="button"
                            onClick={startCurrentAudio}
                            disabled={playedParts[activePart] || Boolean(audioLoadError)}
                        >
                            Start Part {activePart + 1} audio
                        </button>
                    ) : null}
                    {listeningStage === "audio" ? <p role="status">Part {activePart + 1} audio is playing. It cannot be paused or replayed.</p> : null}
                    {listeningStage === "between" && activePart < parts.length - 1 ? (
                        <button className="listening-test-button listening-test-button--primary" type="button" onClick={continueToNextPart}>
                            Continue to Part {activePart + 2}
                        </button>
                    ) : null}
                    {listeningStage === "review" ? (
                        <p className="listening-review-timer" role="status">
                            Review your answers: {formatCountdown(reviewSeconds)}
                        </p>
                    ) : null}
                </div>

                <div className="listening-mobile-toggle" role="group" aria-label="Choose test pane">
                    <button type="button" aria-pressed={mobilePane === "transcript"} onClick={() => setMobilePane("transcript")}>
                        Transcript
                    </button>
                    <button type="button" aria-pressed={mobilePane === "questions"} onClick={() => setMobilePane("questions")}>
                        Questions
                    </button>
                </div>

                {hasTextQuestions ? (
                    <div
                        className={`listening-text-layout ${mobilePane === "transcript" ? "show-transcript" : "show-questions"} ${
                            activePartData?.transcript?.trim() ? "has-transcript" : ""
                        }`}
                    >
                        {activePartData?.transcript?.trim() && (
                            <div
                                className="listening-panel listening-transcript"
                                ref={transcriptWrapRef}
                                onMouseUp={handleListeningSelection}
                                onKeyUp={handleListeningSelection}
                                onScroll={hideHighlightMenu}
                            >
                                {highlightMenu.visible &&
                                    highlightMenu.target === "transcript" &&
                                    renderHighlightToolbar()}
                                <div
                                    ref={transcriptContentRef}
                                    dangerouslySetInnerHTML={{
                                        __html: activePartData.transcript,
                                    }}
                                />
                            </div>
                        )}
                        <div
                            className="listening-panel listening-questions"
                            ref={questionsWrapRef}
                            onMouseUp={handleListeningSelection}
                            onKeyUp={handleListeningSelection}
                            onScroll={hideHighlightMenu}
                            onFocusCapture={(event) => {
                                const anchor = event.target.closest("[data-question-index]");
                                if (anchor) setActiveQuestion(Number(anchor.dataset.questionIndex));
                            }}
                        >
                            {highlightMenu.visible &&
                                highlightMenu.target === "questions" &&
                                renderHighlightToolbar()}
                            {partImageUrl && (
                                <img
                                    className="listening-inline-image"
                                    src={partImageUrl}
                                    alt="listening visual"
                                />
                            )}
                            <div
                                className="listening-question-text"
                                ref={questionsContentRef}
                            >
                                {renderQuestionHTML(activePartData, activePart)}
                            </div>
                        </div>
                    </div>
                ) : (
                    partImageUrl && (
                        <div className="test-image" style={{ position: "relative" }}>
                            <img src={partImageUrl} alt="listening" />

                            {partQuestions.map((q, i) => (
                                <div
                                    key={i}
                                    style={{
                                        position: "absolute",
                                        top: `${q.top * 100}%`,
                                        left: `${q.left * 100}%`,
                                        width: `${q.width * 100}%`,
                                    }}
                                >
                                    {q.type === "text" ? (
                                        <input
                                            type="text"
                                            aria-label={`Answer for question ${(questionOffsets[activePart] || 0) + i + 1}`}
                                            value={partAnswers[i] || ""}
                                            onChange={(e) => handleChange(e.target.value, i)}
                                            disabled={!!results}
                                            style={{ width: "100%" }}
                                        />
                                    ) : q.type === "yn" ? (
                                        <select
                                            aria-label={`Answer for question ${(questionOffsets[activePart] || 0) + i + 1}`}
                                            value={partAnswers[i] || ""}
                                            onChange={(e) => handleChange(e.target.value, i)}
                                            disabled={!!results}
                                            style={{ width: "100%" }}
                                        >
                                            <option value="">-- Tanlang --</option>
                                            <option value="yes">Yes</option>
                                            <option value="no">No</option>
                                            <option value="not given">Not Given</option>
                                        </select>
                                    ) : (
                                        <select
                                            aria-label={`Answer for question ${(questionOffsets[activePart] || 0) + i + 1}`}
                                            value={partAnswers[i] || ""}
                                            onChange={(e) => handleChange(e.target.value, i)}
                                            disabled={!!results}
                                            style={{ width: "100%" }}
                                        >
                                            <option value="">-- Tanlang --</option>
                                            {(q.options || []).map((opt, idx) => (
                                                <option key={idx} value={opt}>
                                                    {opt}
                                                </option>
                                            ))}
                                        </select>
                                    )}

                                    {results &&
                                        (partResults[i] ? (
                                            <span className="correct">✅</span>
                                        ) : (
                                            <span className="wrong">
                                                ❌ To‘g‘ri javob: <b>{partQuestions[i]?.value}</b>
                                            </span>
                                        ))}
                                </div>
                            ))}
                        </div>
                    )
                )}
            </div>

            <div className="listening-bottom-bar">
                {!results ? (
                    <>
                        <StudentTestNavigation
                            moduleName="Listening"
                            parts={parts.map((part, partIndex) => ({
                                count: questionCounts[partIndex] || 0,
                                answered: (userAnswers[partIndex] || []).filter((answer) => String(answer || "").trim()).length,
                                answers: userAnswers[partIndex] || [],
                                startNumber: (questionOffsets[partIndex] || 0) + 1,
                            }))}
                            activePart={activePart}
                            activeQuestion={activeQuestion}
                            reviewFlags={reviewFlags}
                            onSelectPart={selectPart}
                            onSelectQuestion={navigateToQuestion}
                            onToggleReview={toggleReviewFlag}
                            onMoveQuestion={moveQuestion}
                        />
                        <div className="listening-bottom-actions">
                            <button className="submit-btn" onClick={handleSubmit} disabled={savingScore}>
                                {savingScore ? "Saving..." : "Submit answers"}
                            </button>
                        </div>
                        {scoreSaveError ? (
                            <p role="alert" style={{ color: "var(--u-danger)" }}>
                                {scoreSaveError}
                            </p>
                        ) : null}
                    </>
                ) : completedResult && !isResultModalOpen ? (
                <button
                    className="submit-btn"
                    type="button"
                    onClick={() => setIsResultModalOpen(true)}
                >
                    Natijani ko‘rish
                </button>
                ) : null}
            </div>

            {testHidden ? (
                <div className="listening-hidden-overlay" role="dialog" aria-modal="false" aria-label="Test hidden">
                    <p>Test content is hidden.</p>
                    <button
                        type="button"
                        className="listening-test-button listening-test-button--primary"
                        onClick={() => setTestHidden(false)}
                        autoFocus
                    >
                        Resume test
                    </button>
                </div>
            ) : null}

            {completedResult && isResultModalOpen ? (
                <TestCompletionScreen
                    result={completedResult}
                    eyebrow="Listening Completed"
                    title="Your listening result is ready"
                    description="Test tugagandan keyin natija shu yerning ustida bitta oynada ko‘rsatiladi."
                    statusText={
                        savingScore
                            ? "Natija accountingizga saqlanmoqda."
                            : "Natija accountingizga saqlandi va sectionlar bo‘yicha review tayyor."
                    }
                    onClose={() => setIsResultModalOpen(false)}
                    primaryActionTo="/account"
                    primaryActionLabel="Open Result Center"
                    secondaryActionTo="/listening"
                    secondaryActionLabel="Take Another Listening Test"
                    comparison={comparison}
                />
            ) : null}

            {showResolvingPrompt ? (
                <ResolvingPrompt
                    onYes={() =>
                        (() => {
                            setShowResolvingPrompt(false);
                            navigate(
                                `/listening/audio/${id}?mode=resolving&solvingAttemptId=${savedResultId}${homeworkId ? `&homeworkId=${encodeURIComponent(homeworkId)}` : ""}`
                            );
                        })()
                    }
                    onNo={() => {
                        setShowResolvingPrompt(false);
                        setIsResultModalOpen(true);
                    }}
                />
            ) : null}
        </div>
    );
}

export default ListeningTest;
