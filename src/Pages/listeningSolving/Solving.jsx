import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useLocation, useNavigate, useParams, Link } from "react-router-dom";
import axios from "../../Api/Axios";
import TestCompletionScreen from "../../components/results/TestCompletionScreen";
import ResolvingPrompt from "../../components/results/ResolvingPrompt";
import { parseMcqOptions } from "../../utils/mcq";
import { renderHtmlWithQuestionTokens } from "../../utils/questionMarkup";
import { createAttemptKey } from "../../utils/resultAttempt";
import "./Solving.css";

const MARKER_REGEX = /\[\[([^\]]+)\]\]/g;
const TFNG_OPTIONS = ["True", "False", "Not Given"];
const YNNG_OPTIONS = ["Yes", "No", "Not Given"];
const DEFAULT_MC_OPTIONS = ["A", "B", "C", "D"];
const HIGHLIGHT_CLASSES = [
    "highlight-yellow",
    "highlight-green",
    "highlight-blue",
];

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

const wrapRangeInClass = (container, range, className) => {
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
        span.className = className;
        span.textContent = text.slice(start, end);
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

const parseOptionsStrict = (rawOptions) => {
    const cleaned = normalizeOptionsString(rawOptions);
    if (!cleaned) return [];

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

const formatDuration = (seconds) => {
    if (!Number.isFinite(seconds) || seconds <= 0) return "—";
    const total = Math.round(seconds);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    if (hours > 0) {
        return `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }
    return `${minutes}:${String(secs).padStart(2, "0")}`;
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

const parseToken = (rawToken) => {
    const [rawType, rawOptions] = rawToken.split(/:(.*)/s);
    const type = normalizeTokenType(rawType);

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
        type === "matchingheadings" ||
        type === "matching" ||
        type === "match" ||
        type === "headings" ||
        type === "heading"
    ) {
        return {
            kind: "select",
            options: parseOptionsStrict(rawOptions).length
                ? parseOptionsStrict(rawOptions)
                : DEFAULT_MC_OPTIONS,
            includeEmpty: true,
        };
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
        if (!parsed) continue;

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
    const mode = query.get("mode") === "resolving" ? "resolving" : "solving";
    const solvingAttemptId = query.get("solvingAttemptId");
    const homeworkId = query.get("homeworkId") || "";
    const token = localStorage.getItem("token");
    const [test, setTest] = useState(null);
    const [parts, setParts] = useState([]);
    const [activePart, setActivePart] = useState(0);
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
    const audioRef = useRef(null);
    const [totalAudioSeconds, setTotalAudioSeconds] = useState(0);
    const autoSubmitTimerRef = useRef(null);
    const autoStartPendingRef = useRef(false);
    const [listeningHighlights, setListeningHighlights] = useState([]);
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

    const audioUrls = useMemo(() => {
        const urls = [];
        const fallback = test?.audioUrl || "";

        if (parts?.length) {
            parts.forEach((part) => {
                const url = part?.audioUrl || fallback;
                if (url) urls.push(url);
            });
        } else if (fallback) {
            urls.push(fallback);
        }

        return Array.from(new Set(urls));
    }, [parts, test?.audioUrl]);

    useEffect(() => {
        const fetchTest = async () => {
            try {
                const res = await axios.get(`/testl/info/${id}`, {
                    headers: token ? { Authorization: `Bearer ${token}` } : {}
                });
                if (!res.data) {
                    setError("Test ma'lumotlari topilmadi.");
                    return;
                }

                setTest(res.data);
                const incomingParts =
                    Array.isArray(res.data.parts) && res.data.parts.length
                        ? res.data.parts
                        : [
                              {
                                  partNumber: 1,
                                  transcript: res.data.transcript || "",
                                  testText: res.data.testText || "",
                                  questions: res.data.questions || [],
                                  imageUrl: res.data.imageUrl || null,
                                  audioUrl: res.data.audioUrl || null,
                              },
                          ];

                setParts(incomingParts);
                setActivePart(0);
                setListeningHighlights(
                    incomingParts.map(() => ({ transcript: [], questions: [] }))
                );
                setResults(null);
                setScoreSummary(null);
                setIsResultModalOpen(false);
                setShowResolvingPrompt(false);
                startedAtRef.current = new Date();

                const answers = incomingParts.map((part) => {
                    const defs = part.testText ? getQuestionDefs(part.testText) : [];
                    const length = defs.length || (part.questions || []).length;
                    return Array(length).fill("");
                });
                setUserAnswers(answers);
            } catch (err) {
                console.error("Test yuklashda xatolik:", err);
                setError("Test yuklashda xatolik yuz berdi.");
            }
        };
        fetchTest();
    }, [id, token, mode]);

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
            highlights.forEach(({ start, end, className }) => {
                const range = createRangeFromOffsets(container, { start, end });
                if (range) wrapRangeInClass(container, range, className);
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

    useEffect(() => {
        let isActive = true;
        setTotalAudioSeconds(0);

        if (!audioUrls.length) return () => {};

        const loadDuration = (url) =>
            new Promise((resolve) => {
                const audio = new Audio();
                audio.preload = "metadata";
                audio.src = url;

                const finalize = (duration) => {
                    audio.removeAttribute("src");
                    audio.load();
                    resolve(duration);
                };

                audio.addEventListener(
                    "loadedmetadata",
                    () => {
                        const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
                        finalize(duration);
                    },
                    { once: true }
                );

                audio.addEventListener(
                    "error",
                    () => {
                        finalize(0);
                    },
                    { once: true }
                );
            });

        Promise.all(audioUrls.map(loadDuration)).then((durations) => {
            if (!isActive) return;
            const total = durations.reduce((sum, value) => sum + (value || 0), 0);
            setTotalAudioSeconds(total);
        });

        return () => {
            isActive = false;
        };
    }, [audioUrls]);

    const handleChange = (val, index) => {
        setUserAnswers((prev) => {
            const next = prev.map((answers) => [...answers]);
            if (!next[activePart]) next[activePart] = [];
            next[activePart][index] = val;
            return next;
        });
    };

    const handleSubmit = useCallback(async () => {
        if (!test || results) return;

        if (audioRef.current) {
            audioRef.current.pause();
        }
        if (autoSubmitTimerRef.current) {
            clearTimeout(autoSubmitTimerRef.current);
            autoSubmitTimerRef.current = null;
        }

        let resultSaved = false;
        setScoreSummary(null);
        setScoreSaveError("");
        try {
            setSavingScore(true);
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
            setSavingScore(false);
        }
    }, [test, parts, userAnswers, results, mode, solvingAttemptId, homeworkId]);

    const startAutoTimer = useCallback(() => {
        if (results) return;
        if (totalAudioSeconds <= 0) {
            autoStartPendingRef.current = true;
            return;
        }
        if (autoSubmitTimerRef.current) return;

        autoSubmitTimerRef.current = setTimeout(() => {
            autoSubmitTimerRef.current = null;
            if (audioRef.current) {
                audioRef.current.pause();
            }
            handleSubmit();
        }, Math.ceil(totalAudioSeconds * 1000));
    }, [handleSubmit, results, totalAudioSeconds]);

    useEffect(() => {
        if (autoStartPendingRef.current && totalAudioSeconds > 0) {
            startAutoTimer();
            autoStartPendingRef.current = false;
        }
    }, [totalAudioSeconds, startAutoTimer]);

    useEffect(() => {
        if (results && autoSubmitTimerRef.current) {
            clearTimeout(autoSubmitTimerRef.current);
            autoSubmitTimerRef.current = null;
        }
    }, [results]);

    useEffect(() => {
        autoStartPendingRef.current = false;
        if (autoSubmitTimerRef.current) {
            clearTimeout(autoSubmitTimerRef.current);
            autoSubmitTimerRef.current = null;
        }
    }, [id]);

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

    const applyListeningHighlight = (className) => {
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
            if (className) remaining.push({ ...offsets, className });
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
        <div
            className="listening-highlight-toolbar"
            style={{ top: highlightMenu.top, left: highlightMenu.left }}
            onMouseDown={(event) => {
                event.preventDefault();
                event.stopPropagation();
            }}
        >
            <button
                className="highlight-btn highlight-yellow-btn"
                onClick={() => applyListeningHighlight("highlight-yellow")}
                type="button"
            >
                Yellow
            </button>
            <button
                className="highlight-btn highlight-green-btn"
                onClick={() => applyListeningHighlight("highlight-green")}
                type="button"
            >
                Green
            </button>
            <button
                className="highlight-btn highlight-blue-btn"
                onClick={() => applyListeningHighlight("highlight-blue")}
                type="button"
            >
                Blue
            </button>
            <button
                className="highlight-btn highlight-remove-btn"
                onClick={() => applyListeningHighlight("")}
                type="button"
            >
                Remove
            </button>
        </div>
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
            if (parsed.kind === "input") {
                return (
                    <span key={key} className="answer-inline">
                        <input
                            type="text"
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
                return (
                    <span key={key} className="answer-inline">
                        <select
                            value={answers[currentIndex] || ""}
                            onChange={(e) => handleChange(e.target.value, currentIndex)}
                            disabled={!!results}
                        >
                            {parsed.includeEmpty !== false && <option value=""></option>}
                            {parsed.options.map((opt, optIndex) => (
                                <option key={`select-${currentIndex}-${optIndex}`} value={opt}>
                                    {opt}
                                </option>
                            ))}
                        </select>
                        {renderFeedback(currentIndex)}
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
            renderToken: ({ parsed, currentIndex, key }) =>
                renderTokenElement(parsed, currentIndex, key),
        });
    };

    const activePartData = parts[activePart];
    const hasTextQuestions = !!activePartData?.testText?.trim();
    const partImageUrl = activePartData?.imageUrl || test?.imageUrl;
    const partQuestions = activePartData?.questions || [];
    const partAnswers = userAnswers[activePart] || [];
    const partResults = results?.[activePart] || [];
    const audioSrc = activePartData?.audioUrl || test?.audioUrl || "";
    const shouldAutoSubmitOnEnded = audioUrls.length <= 1;
    const totalAudioLabel = mode === "resolving"
        ? "No Time Limit"
        : totalAudioSeconds > 0 ? formatDuration(totalAudioSeconds) : audioUrls.length ? "Hisoblanmoqda..." : "—";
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
        audioRef.current.load();
        audioRef.current.currentTime = 0;
    }, [audioSrc]);

    if (error) return <p style={{ color: "var(--u-danger)" }}>{error}</p>;
    if (!test) return <p>Loading test...</p>;

    return (
        <div className="listeningform">
            <header>
                <div className="listening-header-left">
                    <h1>{test.title || "Listening Test"}</h1>
                    <span className="listening-time">
                        {mode === "resolving" ? "Resolving Mode · " : "Audio time: "}{totalAudioLabel}
                    </span>
                </div>
                <Link to="/listening" className="menu-item">
                    All IELTS Listening Tests
                </Link>
            </header>

            {parts.length > 1 && (
                <div className="listening-part-tabs">
                    {parts.map((_, i) => (
                        <button
                            key={`part-tab-${i}`}
                            type="button"
                            className={activePart === i ? "active" : ""}
                            onClick={() => setActivePart(i)}
                        >
                            Part {i + 1}
                        </button>
                    ))}
                </div>
            )}

            <div className="media-section">
                <div className="audio-player">
                    <audio
                        key={audioSrc || "no-audio"}
                        ref={audioRef}
                        controls
                        onEnded={mode === "solving" && shouldAutoSubmitOnEnded ? handleSubmit : undefined}
                        onPlay={mode === "solving" ? startAutoTimer : undefined}
                    >
                        <source
                            src={audioSrc || undefined}
                            type={getAudioMime(audioSrc)}
                        />
                        Sizning brauzeringiz audio qo‘llab-quvvatlamaydi.
                    </audio>
                </div>

                {hasTextQuestions ? (
                    <div
                        className={`listening-text-layout ${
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
                                            value={partAnswers[i] || ""}
                                            onChange={(e) => handleChange(e.target.value, i)}
                                            disabled={!!results}
                                            style={{ width: "100%" }}
                                        />
                                    ) : q.type === "yn" ? (
                                        <select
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

            {!results ? (
                <>
                    <button className="submit-btn" onClick={handleSubmit} disabled={savingScore}>
                        {savingScore ? "Saving..." : "Javobni yuborish"}
                    </button>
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
