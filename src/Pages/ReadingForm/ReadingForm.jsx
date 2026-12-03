import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { FaClock } from "react-icons/fa6";
import {
    FiMaximize,
    FiMinimize,
    FiPause,
    FiPlay,
    FiRotateCcw,
} from "react-icons/fi";
import { useLocation, useNavigate, useParams } from "react-router-dom";

import axios from "../../Api/Axios";
import TestCompletionScreen from "../../components/results/TestCompletionScreen";
import ResolvingPrompt from "../../components/results/ResolvingPrompt";
import HighlightPopover from "../../components/student-test/HighlightPopover";
import StudentTestNavigation from "../../components/student-test/StudentTestNavigation";
import TestSettings from "../../components/student-test/TestSettings";
import useAutoSubmitAtZero from "../../components/student-test/useAutoSubmitAtZero";
import { parseMcqOptions } from "../../utils/mcq";
import { renderHtmlWithQuestionTokens } from "../../utils/questionMarkup";
import {
    formatWordLimit,
    getDisabledMatchingOptions,
    parseExtendedQuestionToken,
    parseWordLimit,
} from "../../utils/questionTokenSupport";
import { createAttemptKey } from "../../utils/resultAttempt";

import "./ReadingForm.css";

const MARKER_REGEX = /\[\[([^\]]+)\]\]/g;
const TFNG_OPTIONS = ["True", "False", "Not Given"];
const YNNG_OPTIONS = ["Yes", "No", "Not Given"];
const DEFAULT_MC_OPTIONS = ["A", "B", "C", "D"];

const ACADEMIC_BAND_TABLE = [
    { min: 39, max: 40, band: 9 },
    { min: 37, max: 38, band: 8.5 },
    { min: 35, max: 36, band: 8 },
    { min: 33, max: 34, band: 7.5 },
    { min: 30, max: 32, band: 7 },
    { min: 27, max: 29, band: 6.5 },
    { min: 23, max: 26, band: 6 },
    { min: 19, max: 22, band: 5.5 },
    { min: 15, max: 18, band: 5 },
    { min: 12, max: 14, band: 4.5 },
    { min: 9, max: 11, band: 4 },
    { min: 5, max: 8, band: 3 },
];

const GENERAL_BAND_TABLE = [
    { min: 39, max: 40, band: 9 },
    { min: 38, max: 38, band: 8.5 },
    { min: 37, max: 37, band: 8 },
    { min: 36, max: 36, band: 7.5 },
    { min: 34, max: 35, band: 7 },
    { min: 32, max: 33, band: 6.5 },
    { min: 30, max: 31, band: 6 },
    { min: 27, max: 29, band: 5.5 },
    { min: 23, max: 26, band: 5 },
    { min: 19, max: 22, band: 4.5 },
    { min: 15, max: 18, band: 4 },
    { min: 12, max: 14, band: 3 },
];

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

const parseToken = (rawToken, precedingText = "") => {
    const [rawType, rawOptions] = rawToken.split(/:(.*)/s);
    const type = normalizeTokenType(rawType);
    const extendedToken = parseExtendedQuestionToken(
        rawToken,
        DEFAULT_MC_OPTIONS
    );
    if (extendedToken) return extendedToken;

    if (inputTypes.has(type)) {
        return {
            kind: "input",
            ...parseWordLimit(rawOptions, precedingText),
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

    if (type === "checkbox" || type === "multi") {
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

    return null;
};

const getQuestionDefs = (html) => {
    const regex = new RegExp(MARKER_REGEX);
    const defs = [];
    let match;

    while ((match = regex.exec(html))) {
        const parsed = parseToken(match[1]);
        if (!parsed || parsed.countQuestion === false) continue;

        const isMulti = parsed.kind === "multi";
        const max = isMulti ? Math.max(1, Number(parsed.max) || 1) : 1;

        defs.push({
            type:
                parsed.kind === "input"
                    ? "text"
                    : parsed.kind === "multi"
                        ? "multi"
                        : "select",
            max,
        });
    }

    return defs;
};

const normalizeAnswer = (value) =>
    String(value || "")
        .trim()
        .replace(/\s+/g, " ")
        .toLowerCase();

const normalizeMultiList = (value) =>
    Array.from(
        new Set(
            splitMultiValue(value)
                .map((item) => normalizeAnswer(item))
                .filter(Boolean)
        )
    );

const getMultiScore = (userValue, correctValue) => {
    const userList = normalizeMultiList(userValue);
    const correctList = normalizeMultiList(correctValue);
    if (!userList.length || !correctList.length) return 0;

    const correctSet = new Set(correctList);
    let score = 0;
    userList.forEach((item) => {
        if (correctSet.has(item)) score += 1;
    });
    return score;
};

const isCorrectAnswer = (userValue, correctValue) => {
    const user = normalizeAnswer(userValue);
    const correct = normalizeAnswer(correctValue);
    if (!user || !correct) return false;

    const alternatives = correct
        .split(/\/|\|/g)
        .map((item) => item.trim())
        .filter(Boolean);

    return alternatives.includes(user);
};

const getBandScore = (rawScore, table) => {
    for (const row of table) {
        if (rawScore >= row.min && rawScore <= row.max) return row.band;
    }
    return "<3.0";
};

const createTextWalker = (container) =>
    document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
        acceptNode: (node) => {
            if (!node.nodeValue || !node.nodeValue.trim()) {
                return NodeFilter.FILTER_REJECT;
            }
            const parent = node.parentElement;
            if (!parent) return NodeFilter.FILTER_REJECT;
            if (
                parent.closest(
                    "input, select, option, textarea, button, script, style"
                )
            ) {
                return NodeFilter.FILTER_REJECT;
            }
            if (parent.closest(".highlight-toolbar")) {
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
        try {
            if (!range.intersectsNode(node)) continue;
        } catch (err) {
            continue;
        }

        let start = 0;
        let end = node.nodeValue?.length || 0;

        if (range.startContainer === node) {
            start = range.startOffset;
        }

        if (range.endContainer === node) {
            end = range.endOffset;
        }

        if (start < end) {
            length += end - start;
        }
    }

    return length;
};

const createRangeFromOffsets = (container, offsets) => {
    if (!offsets) return null;
    const { start, end } = offsets;
    const range = document.createRange();

    let current = 0;
    let startNode = null;
    let endNode = null;
    let startOffset = 0;
    let endOffset = 0;

    const walker = createTextWalker(container);

    while (walker.nextNode()) {
        const node = walker.currentNode;
        const length = node.nodeValue?.length || 0;
        const next = current + length;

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

    range.setStart(
        startNode,
        Math.min(startOffset, startNode.nodeValue.length)
    );
    range.setEnd(endNode, Math.min(endOffset, endNode.nodeValue.length));
    return range;
};

const unwrapHighlightSpan = (highlight) => {
    const parent = highlight.parentNode;
    if (!parent) return;

    while (highlight.firstChild) {
        parent.insertBefore(highlight.firstChild, highlight);
    }

    parent.removeChild(highlight);
    parent.normalize();
};

const removeHighlightInRange = (container, range) => {
    const highlights = container.querySelectorAll(
        "mark.highlight-yellow, mark.highlight-green, mark.highlight-pink, mark.highlight-note, span.highlight-yellow, span.highlight-green, span.highlight-pink"
    );

    highlights.forEach((span) => {
        try {
            if (!range.intersectsNode(span)) return;
        } catch (err) {
            return;
        }

        unwrapHighlightSpan(span);
    });
};

const removeAllHighlights = (container) => {
    if (!container) return;
    const highlights = container.querySelectorAll(
        "mark.highlight-yellow, mark.highlight-green, mark.highlight-pink, mark.highlight-note, span.highlight-yellow, span.highlight-green, span.highlight-pink"
    );
    highlights.forEach((span) => unwrapHighlightSpan(span));
};

const getTextNodesInRange = (container, range) => {
    const nodes = [];
    const walker = createTextWalker(container);

    while (walker.nextNode()) {
        const node = walker.currentNode;
        try {
            if (!range.intersectsNode(node)) continue;
        } catch (err) {
            continue;
        }
        nodes.push(node);
    }

    return nodes;
};

const wrapRangeInClass = (container, range, className, note = "") => {
    const textNodes = getTextNodesInRange(container, range);

    textNodes.forEach((node) => {
        const length = node.nodeValue?.length || 0;
        if (!length) return;
        const startOffset =
            node === range.startContainer ? range.startOffset : 0;
        const endOffset = node === range.endContainer ? range.endOffset : length;

        if (startOffset === endOffset) return;

        const text = node.nodeValue || "";
        const before = text.slice(0, startOffset);
        const middle = text.slice(startOffset, endOffset);
        const after = text.slice(endOffset);

        const fragment = document.createDocumentFragment();
        if (before) fragment.appendChild(document.createTextNode(before));
        if (middle) {
            const mark = document.createElement("mark");
            mark.className = className || "highlight-note";
            mark.textContent = middle;
            if (note) {
                mark.dataset.note = "true";
                mark.title = note;
                mark.setAttribute("aria-label", `${middle}. Note: ${note}`);
            }
            fragment.appendChild(mark);
        }
        if (after) fragment.appendChild(document.createTextNode(after));

        node.parentNode.replaceChild(fragment, node);
    });
};

function ReadingForm() {
    const { testId } = useParams();
    const location = useLocation();
    const navigate = useNavigate();
    const query = new URLSearchParams(location.search);
    const mode = query.get("mode") === "resolving" ? "resolving" : "solving";
    const solvingAttemptId = query.get("solvingAttemptId");
    const homeworkId = query.get("homeworkId") || "";
    const isMockExam = query.get("mockExam") === "1";
    const token = localStorage.getItem("token");

    /* ================= STATE ================= */

    const [test, setTest] = useState(null);
    const [loadError, setLoadError] = useState("");
    const [activePassage, setActivePassage] = useState(0);
    const [userAnswers, setUserAnswers] = useState([]);
    const [reviewFlags, setReviewFlags] = useState([]);
    const [secondsLeft, setSecondsLeft] = useState(3600);
    const [isTimerPaused, setIsTimerPaused] = useState(false);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [fullscreenError, setFullscreenError] = useState("");
    const [panelWidth, setPanelWidth] = useState(50);
    const [testHidden, setTestHidden] = useState(false);
    const [fontSize, setFontSize] = useState("m");
    const [background, setBackground] = useState("white");
    const [mobilePane, setMobilePane] = useState("questions");
    const [activeQuestion, setActiveQuestion] = useState(0);
    const [navigationKey, setNavigationKey] = useState(0);
    const [hasChecked, setHasChecked] = useState(false);
    const [displayedScore, setDisplayedScore] = useState(0);
    const [scoreResult, setScoreResult] = useState(null);
    const [isResultModalOpen, setIsResultModalOpen] = useState(false);
    const [savingScore, setSavingScore] = useState(false);
    const [scoreSaveError, setScoreSaveError] = useState("");
    const [showResolvingPrompt, setShowResolvingPrompt] = useState(false);
    const [savedResultId, setSavedResultId] = useState(null);
    const [comparison, setComparison] = useState(null);
    const startedAtRef = useRef(new Date());
    const [readingHtml, setReadingHtml] = useState([]);
    const [questionHighlights, setQuestionHighlights] = useState([]);
    const [highlightMenu, setHighlightMenu] = useState({
        visible: false,
        top: 0,
        left: 0,
        target: null,
    });

    const readingWrapRef = useRef(null);
    const readingContentRef = useRef(null);
    const questionWrapRef = useRef(null);
    const questionContentRef = useRef(null);
    const testWrapperRef = useRef(null);
    const splitterRef = useRef(null);
    const pendingQuestionRef = useRef(null);
    const selectionOffsetsRef = useRef(null);
    const selectionTargetRef = useRef(null);
    const passageScrollPositionsRef = useRef(new Map());
    const previousPassageRef = useRef(0);
    const mockExamLoadedRef = useRef(false);

    /* ================= LOAD TEST ================= */

    useEffect(() => {
        setLoadError("");
        mockExamLoadedRef.current = false;
        axios
            .get(isMockExam ? "/mock-exam/section/reading" : `/test/${testId}`, {
                headers: token ? { Authorization: `Bearer ${token}` } : {}
            })
            .then((res) => {
                const sectionData = isMockExam ? res.data : null;
                const data = isMockExam ? res.data.test : res.data;
                if (!data) throw new Error("The Reading test could not be loaded.");
                passageScrollPositionsRef.current.clear();
                previousPassageRef.current = 0;
                setTest(data);
                setReadingHtml(data.passages.map((p) => p.readingText || ""));
                setQuestionHighlights(data.passages.map(() => []));

                const answers = data.passages.map((p) => {
                    const defs = getQuestionDefs(p.testText || "");
                    return Array(defs.length).fill("");
                });
                let draft = null;
                if (!isMockExam && mode === "solving") {
                    try {
                        draft = JSON.parse(localStorage.getItem(`ielts-reading-draft:${testId}`) || "null");
                    } catch (error) {
                        console.warn("Reading draft could not be restored.", error);
                    }
                }
                setUserAnswers(
                    isMockExam && Array.isArray(sectionData?.answers)
                        ? answers.map((emptyAnswers, index) =>
                              emptyAnswers.map((_, questionIndex) =>
                                  sectionData.answers?.[index]?.[questionIndex] || ""
                              )
                          )
                        : answers.map((emptyAnswers, index) =>
                              Array.isArray(draft?.answers?.[index])
                                  ? emptyAnswers.map((_, questionIndex) => draft.answers[index][questionIndex] || "")
                                  : emptyAnswers
                          )
                );
                setReviewFlags(
                    answers.map((emptyAnswers, index) =>
                        emptyAnswers.map((_, questionIndex) =>
                            Boolean(draft?.reviewFlags?.[index]?.[questionIndex])
                        )
                    )
                );
                if (Array.isArray(draft?.readingHtml)) setReadingHtml(data.passages.map((p, index) => draft.readingHtml[index] || p.readingText || ""));
                if (Array.isArray(draft?.questionHighlights)) setQuestionHighlights(data.passages.map((_, index) => draft.questionHighlights[index] || []));
                setFontSize(["s", "m", "l"].includes(draft?.fontSize) ? draft.fontSize : "m");
                setBackground(["white", "yellow", "dark"].includes(draft?.background) ? draft.background : "white");
                setSecondsLeft(
                    isMockExam
                        ? sectionData.remainingSeconds
                        : Number.isInteger(draft?.secondsLeft) && draft.secondsLeft > 0
                            ? draft.secondsLeft
                            : 3600
                );
                setIsTimerPaused(false);
                setActiveQuestion(0);
                setHasChecked(false);
                setScoreResult(null);
                setIsResultModalOpen(false);
                setShowResolvingPrompt(false);
                startedAtRef.current = new Date(sectionData?.startedAt || Date.now());
                mockExamLoadedRef.current = true;
            })
            .catch((err) => {
                console.log("LOAD ERROR:", err.response?.data || err);
                if (isMockExam && err.response?.status === 403) {
                    navigate("/mock-exam", { replace: true });
                    return;
                }
                setLoadError(
                    err.response?.data?.message ||
                    err.message ||
                    "The reading test could not be loaded."
                );
            });
    }, [testId, token, mode, isMockExam, navigate]);

    useEffect(() => {
        if (!isMockExam || !mockExamLoadedRef.current || !userAnswers.length) return undefined;
        const timer = window.setTimeout(() => {
            axios.put("/mock-exam/section/reading/progress", { answers: userAnswers })
                .catch((requestError) => {
                    if (requestError.response?.status === 409 || requestError.response?.status === 403) {
                        navigate("/mock-exam", { replace: true });
                    } else {
                        setScoreSaveError(
                            requestError.response?.data?.message ||
                                "Your Reading answers could not be saved."
                        );
                    }
                });
        }, 350);
        return () => window.clearTimeout(timer);
    }, [isMockExam, navigate, userAnswers]);

    useEffect(() => {
        if (!test || mode !== "solving" || !userAnswers.length) return;
        localStorage.setItem(
            `ielts-reading-draft:${testId}`,
            JSON.stringify({
                answers: userAnswers,
                reviewFlags,
                secondsLeft,
                readingHtml,
                questionHighlights,
                fontSize,
                background,
            })
        );
    }, [test, testId, mode, userAnswers, reviewFlags, secondsLeft, readingHtml, questionHighlights, fontSize, background]);

    useEffect(() => {
        setHighlightMenu((prev) =>
            prev.visible ? { ...prev, visible: false, target: null } : prev
        );
        selectionOffsetsRef.current = null;
        selectionTargetRef.current = null;
    }, [activePassage]);

    useEffect(() => {
        const handleDocumentMouseDown = (event) => {
            const readingWrap = readingWrapRef.current;
            const questionWrap = questionWrapRef.current;
            if (
                (readingWrap && readingWrap.contains(event.target)) ||
                (questionWrap && questionWrap.contains(event.target))
            ) {
                return;
            }
            setHighlightMenu((prev) =>
                prev.visible ? { ...prev, visible: false, target: null } : prev
            );
            selectionOffsetsRef.current = null;
            selectionTargetRef.current = null;
        };

        document.addEventListener("mousedown", handleDocumentMouseDown);
        return () => {
            document.removeEventListener("mousedown", handleDocumentMouseDown);
        };
    }, []);

    /* ================= TIMER ================= */

    useEffect(() => {
        if (mode === "resolving" || secondsLeft <= 0 || isTimerPaused) return;

        const timer = setInterval(() => {
            setSecondsLeft((prev) => prev - 1);
        }, 1000);

        return () => clearInterval(timer);
    }, [secondsLeft, mode, isTimerPaused]);

    useEffect(() => {
        const target = scoreResult?.totalCorrect || 0;
        if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
            setDisplayedScore(target);
            return undefined;
        }

        let frame;
        const startedAt = performance.now();
        const duration = 550;
        const animate = (now) => {
            const progress = Math.min(1, (now - startedAt) / duration);
            setDisplayedScore(Math.round(target * progress));
            if (progress < 1) frame = requestAnimationFrame(animate);
        };
        frame = requestAnimationFrame(animate);
        return () => cancelAnimationFrame(frame);
    }, [scoreResult]);

    useEffect(() => {
        const handleFullscreenChange = () => {
            setIsFullscreen(document.fullscreenElement === testWrapperRef.current);
        };
        document.addEventListener("fullscreenchange", handleFullscreenChange);
        return () =>
            document.removeEventListener("fullscreenchange", handleFullscreenChange);
    }, []);

    useEffect(() => {
        const pending = pendingQuestionRef.current;
        if (pending == null || pending.passage !== activePassage) return undefined;

        const timeout = window.setTimeout(() => {
            const anchor = questionContentRef.current?.querySelector(
                `[data-question-index="${pending.index}"]`
            );
            if (!anchor) return;

            anchor.scrollIntoView({ behavior: "smooth", block: "center" });
            const focusTarget = anchor.querySelector("input:not([type=checkbox]):not([type=radio]), select, input[type=checkbox], input[type=radio]");
            focusTarget?.focus({ preventScroll: true });
            setActiveQuestion(pending.index);
            pendingQuestionRef.current = null;
        }, 60);
        return () => window.clearTimeout(timeout);
    }, [activePassage, navigationKey]);

    /* ================= FORMAT TIME ================= */

    const formatTime = (sec) => {
        const min = Math.floor(sec / 60);
        const s = sec % 60;
        return `${String(min).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    };

    /* ================= ANSWER CHANGE ================= */

    const handleChange = useCallback((value, index) => {
        setUserAnswers((prev) => {
            const copy = [...prev];
            copy[activePassage] = [...(copy[activePassage] || [])];
            copy[activePassage][index] = value;
            return copy;
        });
    }, [activePassage]);

    const questionCounts = useMemo(
        () =>
            (test?.passages || []).map((item) =>
                getQuestionDefs(item.testText || "").length
            ),
        [test]
    );

    const questionOffsets = useMemo(() => {
        let total = 0;
        return questionCounts.map((count) => {
            const offset = total;
            total += count;
            return offset;
        });
    }, [questionCounts]);

    const navigateToQuestion = useCallback((passageIndex, questionIndex) => {
        pendingQuestionRef.current = {
            passage: passageIndex,
            index: questionIndex,
        };
        setActiveQuestion(questionIndex);
        setNavigationKey((key) => key + 1);
        if (passageIndex !== activePassage) setActivePassage(passageIndex);
    }, [activePassage]);

    const moveQuestion = (direction) => {
        const count = questionCounts[activePassage] || 0;
        let nextPassage = activePassage;
        let nextQuestion = activeQuestion + direction;

        if (nextQuestion < 0 && activePassage > 0) {
            nextPassage -= 1;
            nextQuestion = (questionCounts[nextPassage] || 1) - 1;
        } else if (nextQuestion >= count && activePassage < questionCounts.length - 1) {
            nextPassage += 1;
            nextQuestion = 0;
        }

        if (nextQuestion >= 0 && nextQuestion < (questionCounts[nextPassage] || 0)) {
            navigateToQuestion(nextPassage, nextQuestion);
        }
    };

    const getQuestionStatus = useCallback((passageIndex, questionIndex) => {
        if (!hasChecked) return "";
        const questionMeta = test?.passages?.[passageIndex]?.questions?.[questionIndex] || {};
        const correctValue =
            questionMeta.value ||
            (Array.isArray(questionMeta.answer) ? questionMeta.answer.join(" / ") : "") ||
            "";
        if (!correctValue.trim()) return "unanswered";

        const value = userAnswers[passageIndex]?.[questionIndex] || "";
        if (!String(value).trim()) return "unanswered";

        const definition = getQuestionDefs(
            test?.passages?.[passageIndex]?.testText || ""
        )[questionIndex];
        const weight = definition?.type === "multi" ? definition.max || 1 : 1;
        const earned = definition?.type === "multi"
            ? Math.min(getMultiScore(value, correctValue), weight)
            : isCorrectAnswer(value, correctValue) ? 1 : 0;
        return earned === weight ? "correct" : "wrong";
    }, [hasChecked, test, userAnswers]);

    const getCorrectValue = useCallback((passageIndex, questionIndex) => {
        const questionMeta =
            test?.passages?.[passageIndex]?.questions?.[questionIndex] || {};
        return questionMeta.value ||
            (Array.isArray(questionMeta.answer) ? questionMeta.answer.join(" / ") : "") ||
            "";
    }, [test]);

    const getAnsweredCount = useCallback(
        (passageIndex) =>
            (userAnswers[passageIndex] || []).filter((answer) =>
                String(answer || "").trim()
            ).length,
        [userAnswers]
    );

    const toggleReviewFlag = (passageIndex, questionIndex) => {
        setReviewFlags((previous) => {
            const next = previous.map((flags) => [...flags]);
            if (!next[passageIndex]) next[passageIndex] = [];
            next[passageIndex][questionIndex] = !next[passageIndex][questionIndex];
            return next;
        });
    };

    const toggleFullscreen = async () => {
        const wrapper = testWrapperRef.current;
        if (!wrapper) return;
        try {
            setFullscreenError("");
            if (document.fullscreenElement) {
                await document.exitFullscreen();
            } else if (wrapper.requestFullscreen) {
                await wrapper.requestFullscreen();
            } else {
                setFullscreenError("Fullscreen is not supported by this browser.");
            }
        } catch (error) {
            setFullscreenError(error.message || "Could not change fullscreen mode.");
        }
    };

    const restartTimer = () => {
        startedAtRef.current = new Date();
        setSecondsLeft(3600);
        setIsTimerPaused(false);
    };

    const retryAnswers = () => {
        setHasChecked(false);
        setScoreResult(null);
        setScoreSaveError("");
        setIsResultModalOpen(false);
        setShowResolvingPrompt(false);
        setComparison(null);
    };

    const startResize = (event) => {
        event.preventDefault();
        const wrapper = splitterRef.current?.parentElement;
        if (!wrapper) return;
        const bounds = wrapper.getBoundingClientRect();
        const updateWidth = (moveEvent) => {
            const nextWidth = ((moveEvent.clientX - bounds.left) / bounds.width) * 100;
            setPanelWidth(Math.min(68, Math.max(32, nextWidth)));
        };
        const stopResize = () => {
            window.removeEventListener("pointermove", updateWidth);
            window.removeEventListener("pointerup", stopResize);
        };
        window.addEventListener("pointermove", updateWidth);
        window.addEventListener("pointerup", stopResize, { once: true });
    };

    const calculateScores = () => {
        if (!test) {
            return {
                totalCorrect: 0,
                totalQuestions: 0,
                passageCorrect: 0,
                passageTotal: 0,
                passageResults: [],
                academicBand: "N/A",
                generalBand: "N/A",
                bandAvailable: false,
                hasAnswerKey: false,
                correctAnswers: [],
                wrongAnswers: [],
            };
        }

        let totalCorrect = 0;
        let totalQuestions = 0;
        let passageCorrect = 0;
        let passageTotal = 0;
        let hasAnswerKey = false;
        let globalQuestionNumber = 0;
        const passageResults = test.passages.map(() => ({
            correct: 0,
            total: 0
        }));
        const correctAnswers = [];
        const wrongAnswers = [];

        test.passages.forEach((p, pIndex) => {
            const defs = getQuestionDefs(p.testText || "");
            const answers = userAnswers[pIndex] || [];
            const answerKey = p.questions || [];

            defs.forEach((def, qIndex) => {
                globalQuestionNumber += 1;
                const weight = def.type === "multi" ? def.max || 1 : 1;
                totalQuestions += weight;
                passageResults[pIndex].total += weight;
                if (pIndex === activePassage) passageTotal += weight;

                const questionMeta = answerKey[qIndex] || {};
                const correctValue =
                    questionMeta.value ||
                    (Array.isArray(questionMeta.answer)
                        ? questionMeta.answer.join(" / ")
                        : "") ||
                    "";
                if (correctValue.trim()) hasAnswerKey = true;

                const userValue = answers[qIndex] || "";
                let earned = 0;
                if (def.type === "multi") {
                    earned = getMultiScore(userValue, correctValue);
                    earned = Math.min(earned, weight);
                } else if (isCorrectAnswer(userValue, correctValue)) {
                    earned = 1;
                }

                const reviewItem = {
                    questionNumber: globalQuestionNumber,
                    groupNumber: pIndex + 1,
                    label: `Passage ${pIndex + 1} · Q${globalQuestionNumber}`,
                    prompt: questionMeta.question || `Question ${globalQuestionNumber}`,
                    questionType: def.type,
                    userAnswer: String(userValue || ""),
                    correctAnswer: correctValue,
                    explanation: correctValue
                        ? `Correct answer: ${correctValue}. Re-read the relevant part of Passage ${pIndex + 1}.`
                        : "No official answer key was provided for this item."
                };

                if (earned > 0) {
                    totalCorrect += earned;
                    passageResults[pIndex].correct += earned;
                    if (pIndex === activePassage) passageCorrect += earned;
                }

                if (earned === weight && weight > 0) {
                    correctAnswers.push(reviewItem);
                } else if (
                    String(userValue || "").trim() ||
                    String(correctValue || "").trim()
                ) {
                    wrongAnswers.push(reviewItem);
                }
            });
        });

        const bandAvailable = totalQuestions === 40;
        const academicBand = bandAvailable
            ? getBandScore(totalCorrect, ACADEMIC_BAND_TABLE)
            : "N/A";
        const generalBand = bandAvailable
            ? getBandScore(totalCorrect, GENERAL_BAND_TABLE)
            : "N/A";

        return {
            totalCorrect,
            totalQuestions,
            passageCorrect,
            passageTotal,
            passageResults,
            academicBand,
            generalBand,
            bandAvailable,
            hasAnswerKey,
            correctAnswers,
            wrongAnswers,
        };
    };

    /* ================= SUBMIT ================= */

    const handleSubmit = async () => {
        if (!test) return;
        if (isMockExam) {
            if (savingScore) return;
            setSavingScore(true);
            setScoreSaveError("");
            try {
                await axios.post("/mock-exam/section/reading/submit", {
                    answers: userAnswers
                });
                navigate("/mock-exam", { replace: true });
            } catch (requestError) {
                if (requestError.response?.status === 409 || requestError.response?.status === 403) {
                    navigate("/mock-exam", { replace: true });
                } else {
                    setScoreSaveError(
                        requestError.response?.data?.message ||
                            "Your Reading answers could not be submitted."
                    );
                }
            } finally {
                setSavingScore(false);
            }
            return;
        }
        setHasChecked(true);
        const result = calculateScores();
        if (!result.hasAnswerKey) {
            setScoreResult(result);
            return;
        }

        const token = localStorage.getItem("token");
        if (!token) {
            setScoreResult(null);
            setScoreSaveError("Sign in to submit and view the authoritative score.");
            return;
        }

        let resultSaved = false;
        setScoreResult(null);
        setScoreSaveError("");
        try {
            setSavingScore(true);
            const attemptKey = createAttemptKey("reading", test._id);
            const response = await axios.post(
                "/score/add",
                {
                    testId: test._id,
                    homeworkId: homeworkId || undefined,
                    attemptKey,
                    mode,
                    solvingAttemptId: mode === "resolving" ? solvingAttemptId : undefined,
                    startedAt: startedAtRef.current.toISOString(),
                    completedAt: new Date().toISOString(),
                    timeSpent: Math.round((Date.now() - startedAtRef.current.getTime()) / 1000),
                    answers: userAnswers
                },
                {
                    headers: { Authorization: `Bearer ${token}` }
                }
            );
            const savedId = response.data?.result?._id;
            const savedReading = response.data?.result?.reading;
            if (!savedReading) throw new Error("The server did not return the saved Reading result.");
            resultSaved = true;
            setScoreResult({
                ...result,
                totalCorrect: savedReading.rawScore,
                totalQuestions: savedReading.rawTotal,
                passageResults: savedReading.passageScores,
                academicBand: savedReading.academicBand ?? "N/A",
                generalBand: savedReading.generalBand ?? "N/A",
                correctAnswers: savedReading.correctAnswers || [],
                wrongAnswers: savedReading.wrongAnswers || [],
                hasAnswerKey: [
                    ...(savedReading.correctAnswers || []),
                    ...(savedReading.wrongAnswers || [])
                ].some((item) => Boolean(item.correctAnswer))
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
        } catch (err) {
            console.error("Score save error:", err.response?.data || err);
            if (!resultSaved) {
                setScoreResult(null);
                setScoreSaveError(
                    err.response?.data?.message ||
                    err.message ||
                    "The score could not be saved. Please try again."
                );
            }
        } finally {
            setSavingScore(false);
        }
    };

    useAutoSubmitAtZero(
        secondsLeft,
        mode !== "resolving" && !hasChecked && !savingScore,
        handleSubmit
    );

    useEffect(() => {
        const content = readingContentRef.current;
        if (!content) return;

        if (!test) {
            content.innerHTML = "";
            return;
        }

        const html =
            readingHtml[activePassage] ??
            test.passages[activePassage]?.readingText ??
            "";

        if (content.innerHTML !== html) {
            content.innerHTML = html;
        }
    }, [test, readingHtml, activePassage]);

    useEffect(() => {
        const previousPassage = previousPassageRef.current;
        if (previousPassage === activePassage) return;

        const readingWrap = readingWrapRef.current;
        const questionWrap = questionWrapRef.current;
        passageScrollPositionsRef.current.set(previousPassage, {
            reading: readingWrap?.scrollTop || 0,
            questions: questionWrap?.scrollTop || 0,
        });
        const savedPosition =
            passageScrollPositionsRef.current.get(activePassage);
        if (readingWrap) readingWrap.scrollTop = savedPosition?.reading || 0;
        if (questionWrap) questionWrap.scrollTop = savedPosition?.questions || 0;
        previousPassageRef.current = activePassage;
    }, [activePassage]);

    useEffect(() => {
        const content = questionContentRef.current;
        if (!content) return;

        removeAllHighlights(content);

        const highlights = questionHighlights[activePassage] || [];
        highlights.forEach((item) => {
            const range = createRangeFromOffsets(content, item);
            if (range) {
                wrapRangeInClass(content, range, item.className, item.note);
            }
        });
    }, [questionHighlights, activePassage, userAnswers]);

    const passage = test?.passages?.[activePassage];

    const questionNodes = useMemo(() => {
        if (!passage?.testText) return [];

        return renderHtmlWithQuestionTokens({
            html: passage.testText,
            parseToken,
            rootKey: `reading-${activePassage}`,
            renderToken: ({ parsed, currentIndex, key }) => {
                const questionNumber =
                    (questionOffsets[activePassage] || 0) + currentIndex + 1;
                const decorateQuestion = (content) => {
                    const status = getQuestionStatus(activePassage, currentIndex);
                    const correctValue = getCorrectValue(activePassage, currentIndex);
                    return (
                        <span
                            key={key}
                            className={`reading-question-anchor ${
                                status ? `reading-question-anchor--${status}` : ""
                            } ${activeQuestion === currentIndex ? "is-current" : ""}`}
                            data-question-index={currentIndex}
                            data-status={status || undefined}
                            aria-label={`Question ${questionNumber}`}
                        >
                            {content}
                            {hasChecked && status !== "correct" && correctValue ? (
                                <small className="reading-correct-answer">
                                    Correct answer: {correctValue}
                                </small>
                            ) : null}
                        </span>
                    );
                };

                if (parsed.kind === "input") {
                    return decorateQuestion(
                        <span className="question-completion-gap">
                            {formatWordLimit(parsed) ? (
                                <small className="question-word-limit">
                                    {formatWordLimit(parsed)}
                                </small>
                            ) : null}
                            <input
                                aria-label={`Answer for question ${questionNumber}`}
                                value={userAnswers[activePassage]?.[currentIndex] || ""}
                                disabled={hasChecked}
                                onChange={(e) => handleChange(e.target.value, currentIndex)}
                            />
                        </span>
                    );
                }

                if (parsed.kind === "multi") {
                    const selected = splitMultiValue(
                        userAnswers[activePassage]?.[currentIndex]
                    );

                    return decorateQuestion(
                        <span className="preview-multi">
                            {parsed.options.map((opt, optIndex) => {
                                const checked = selected.some(
                                    (item) => item.toLowerCase() === opt.toLowerCase()
                                );

                                return (
                                    <label key={`multi-${currentIndex}-${optIndex}`}>
                                        <input
                                            type="checkbox"
                                            aria-label={`Question ${questionNumber}, option ${opt}`}
                                            checked={checked}
                                            disabled={hasChecked}
                                            onChange={() =>
                                                handleChange(
                                                    toggleMultiValue(
                                                        userAnswers[activePassage]?.[
                                                            currentIndex
                                                        ],
                                                        opt,
                                                        parsed.max || 2
                                                    ),
                                                    currentIndex
                                                )
                                            }
                                        />
                                        {opt}
                                    </label>
                                );
                            })}
                        </span>
                    );
                }

                if (parsed.kind === "select") {
                    const disabledOptions = parsed.reusable === false
                        ? getDisabledMatchingOptions({
                            html: passage.testText,
                            parseToken,
                            answers: userAnswers[activePassage],
                            currentIndex,
                            matchingGroupKey: parsed.matchingGroupKey,
                        })
                        : [];
                    return decorateQuestion(
                        <select
                            aria-label={`Answer for question ${questionNumber}`}
                            value={userAnswers[activePassage]?.[currentIndex] || ""}
                            disabled={hasChecked}
                            onChange={(e) => handleChange(e.target.value, currentIndex)}
                        >
                            {parsed.includeEmpty !== false ? (
                                <option value=""></option>
                            ) : (
                                <option value="" disabled hidden></option>
                            )}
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
                    );
                }

                if (parsed.kind === "example") {
                    return (
                        <span key={key} className="matching-example">
                            Example
                            <select value={parsed.exampleValue} disabled>
                                {parsed.options.map((option) => (
                                    <option key={option} value={option}>{option}</option>
                                ))}
                            </select>
                        </span>
                    );
                }

                if (parsed.kind === "radio") {
                    return decorateQuestion(
                        parsed.optionTexts ? (
                            <span className="mcq-options">
                                {parsed.options.map((opt, optIndex) => (
                                    <label
                                        key={`radio-${currentIndex}-${optIndex}`}
                                        className="mcq-option"
                                    >
                                        <input
                                            type="radio"
                                            name={`radio-${activePassage}-${currentIndex}`}
                                            aria-label={`Question ${questionNumber}, option ${opt}`}
                                            value={opt}
                                            disabled={hasChecked}
                                            checked={
                                                userAnswers[activePassage]?.[currentIndex] === opt
                                            }
                                            onChange={(e) =>
                                                handleChange(e.target.value, currentIndex)
                                            }
                                        />
                                        <b className="mcq-letter">{opt}</b>
                                        <span className="mcq-text">
                                            {parsed.optionTexts[optIndex]}
                                        </span>
                                    </label>
                                ))}
                            </span>
                        ) : (
                            <span>
                                {parsed.options.map((opt, optIndex) => (
                                    <label key={`radio-${currentIndex}-${optIndex}`}>
                                        <input
                                            type="radio"
                                            name={`radio-${activePassage}-${currentIndex}`}
                                            aria-label={`Question ${questionNumber}, option ${opt}`}
                                            value={opt}
                                            disabled={hasChecked}
                                            checked={
                                                userAnswers[activePassage]?.[currentIndex] === opt
                                            }
                                            onChange={(e) =>
                                                handleChange(e.target.value, currentIndex)
                                            }
                                        />
                                        {opt}
                                    </label>
                                ))}
                            </span>
                        )
                    );
                }

                return null;
            },
        });
    }, [
        passage?.testText,
        activePassage,
        activeQuestion,
        questionOffsets,
        userAnswers,
        hasChecked,
        handleChange,
        getQuestionStatus,
        getCorrectValue,
    ]);

    const completedResult = useMemo(() => {
        if (!scoreResult || !test) return null;

        return {
            moduleType: "Reading",
            mode,
            testName: test.name || "Reading Test",
            createdAt: new Date().toISOString(),
            reading: {
                passageScores: scoreResult.passageResults.map((item, index) => ({
                    label: `Passage ${index + 1}`,
                    correct: item.correct,
                    total: item.total
                })),
                rawScore: scoreResult.totalCorrect,
                rawTotal: scoreResult.totalQuestions,
                academicBand: scoreResult.academicBand,
                generalBand: scoreResult.generalBand,
                correctAnswers: scoreResult.correctAnswers || [],
                wrongAnswers: scoreResult.wrongAnswers || []
            }
        };
    }, [scoreResult, test, mode]);

    /* ================= SAFE CHECK ================= */

    if (!test) {
        return (
            <div className="reading-loading" aria-busy={!loadError} role={loadError ? "alert" : "status"}>
                {loadError ? (
                    <>
                        <p>{loadError}</p>
                        <button type="button" className="submit-btn" onClick={() => window.location.reload()}>
                            Reload test
                        </button>
                    </>
                ) : (
                    <>
                        <div className="reading-loading__line platform-skeleton" />
                        <div className="reading-loading__panels">
                            <div className="platform-skeleton" />
                            <div className="platform-skeleton" />
                        </div>
                        <div className="reading-loading__footer platform-skeleton" />
                    </>
                )}
            </div>
        );
    }
    /* ================= HIGHLIGHTS ================= */

    const hideHighlightMenu = () => {
        setHighlightMenu((prev) =>
            prev.visible ? { ...prev, visible: false, target: null } : prev
        );
    };

    const syncReadingHtml = () => {
        const content = readingContentRef.current;
        if (!content) return;

        setReadingHtml((prev) => {
            const next = [...prev];
            next[activePassage] = content.innerHTML;
            return next;
        });
    };

    const getSelectionOffsets = (container, range) => {
        const preRange = document.createRange();
        preRange.selectNodeContents(container);
        preRange.setEnd(range.startContainer, range.startOffset);

        const start = getFilteredTextLength(container, preRange);
        const selectedLength = getFilteredTextLength(container, range);
        return { start, end: start + selectedLength };
    };

    const handleSelection = () => {
        const selection = window.getSelection();
        if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
            hideHighlightMenu();
            selectionOffsetsRef.current = null;
            selectionTargetRef.current = null;
            return;
        }

        const range = selection.getRangeAt(0);
        const readingContent = readingContentRef.current;
        const readingWrap = readingWrapRef.current;
        const questionWrap = questionWrapRef.current;
        const questionContent = questionContentRef.current;

        let target = null;
        let content = null;
        let wrap = null;

        if (readingContent && readingContent.contains(range.commonAncestorContainer)) {
            target = "reading";
            content = readingContent;
            wrap = readingWrap;
        } else if (
            questionContent &&
            questionContent.contains(range.commonAncestorContainer)
        ) {
            target = "questions";
            content = questionContent;
            wrap = questionWrap;
        }

        if (!target || !content || !wrap) {
            hideHighlightMenu();
            selectionOffsetsRef.current = null;
            selectionTargetRef.current = null;
            return;
        }

        const offsets = getSelectionOffsets(content, range);
        if (offsets.start === offsets.end) {
            hideHighlightMenu();
            selectionOffsetsRef.current = null;
            selectionTargetRef.current = null;
            return;
        }

        selectionOffsetsRef.current = offsets;
        selectionTargetRef.current = target;

        const rect = range.getBoundingClientRect();
        const wrapRect = wrap.getBoundingClientRect();
        const top = rect.top - wrapRect.top + wrap.scrollTop - 10;
        const left =
            rect.left - wrapRect.left + wrap.scrollLeft + rect.width / 2;

        setHighlightMenu({
            visible: true,
            top: Math.max(top, 48),
            left: Math.max(left, 8),
            target,
        });
    };

    const applyQuestionHighlight = (className, note = "") => {
        const offsets = selectionOffsetsRef.current;
        if (!offsets) return;

        setQuestionHighlights((prev) => {
            const next = [...prev];
            const current = [...(next[activePassage] || [])];
            const filtered = current.filter(
                (item) => item.end <= offsets.start || item.start >= offsets.end
            );

            if (className) {
                filtered.push({
                    start: offsets.start,
                    end: offsets.end,
                    className,
                    note,
                });
            }

            next[activePassage] = filtered;
            return next;
        });
    };

    const applyHighlight = (className, note = "") => {
        const target = selectionTargetRef.current;
        const offsets = selectionOffsetsRef.current;
        if (!target || !offsets) return;

        if (target === "reading") {
            const content = readingContentRef.current;
            if (!content) return;

            const range = createRangeFromOffsets(content, offsets);
            if (!range) return;

            removeHighlightInRange(content, range);

            if (className) {
                const refreshedRange = createRangeFromOffsets(content, offsets);
                if (refreshedRange) {
                    wrapRangeInClass(content, refreshedRange, className, note);
                }
            }

            syncReadingHtml();
        }

        if (target === "questions") {
            applyQuestionHighlight(className, note);
        }

        hideHighlightMenu();
        selectionOffsetsRef.current = null;
        selectionTargetRef.current = null;

        const selection = window.getSelection();
        if (selection) selection.removeAllRanges();
    };

    const renderHighlightToolbar = () => (
        <HighlightPopover
            top={highlightMenu.top}
            left={highlightMenu.left}
            onHighlight={(className) => applyHighlight(className)}
            onAddNote={() => {
                const note = window.prompt("Add a note for this selection:");
                if (note?.trim()) applyHighlight("highlight-note", note.trim());
            }}
            onClear={() => applyHighlight("")}
            onMouseDown={(event) => {
                event.preventDefault();
                event.stopPropagation();
            }}
        />
    );

    /* ================= UI ================= */

    return (
        <div
            className={`readingform-blue test-font-${fontSize} test-background-${background}${testHidden ? " is-hidden" : ""}`}
            ref={testWrapperRef}
            style={{ "--reading-pane-width": `${panelWidth}%` }}
        >
            <header className="reading-header">
                <div className="reading-header__title">
                    <span className="reading-header__eyebrow">IELTS Reading Test</span>
                    <h1>{test.name}</h1>
                </div>
                <div className="reading-header__controls">
                    <div
                        className={`timer ${
                            secondsLeft < 300 ? "timer--urgent" : secondsLeft < 600 ? "timer--warning" : ""
                        }`}
                        aria-live="off"
                    >
                        <FaClock aria-hidden="true" />
                        {mode === "resolving" ? "No Time Limit" : formatTime(secondsLeft)}
                        {isTimerPaused && mode !== "resolving" ? (
                            <span className="timer__paused">Paused</span>
                        ) : null}
                    </div>
                    {mode !== "resolving" && !isMockExam ? (
                        <>
                            <button
                                type="button"
                                className="test-icon-button"
                                onClick={() => setIsTimerPaused((paused) => !paused)}
                                aria-label={isTimerPaused ? "Resume timer" : "Pause timer"}
                                title={isTimerPaused ? "Resume timer" : "Pause timer"}
                            >
                                {isTimerPaused ? <FiPlay /> : <FiPause />}
                            </button>
                            <button
                                type="button"
                                className="test-icon-button"
                                onClick={restartTimer}
                                aria-label="Restart timer"
                                title="Restart timer"
                            >
                                <FiRotateCcw />
                            </button>
                        </>
                    ) : null}
                    <TestSettings
                        fontSize={fontSize}
                        setFontSize={setFontSize}
                        background={background}
                        setBackground={setBackground}
                    />
                    <button
                        type="button"
                        className="test-icon-button"
                        onClick={() => setTestHidden((hidden) => !hidden)}
                        aria-label={testHidden ? "Resume test" : "Hide test"}
                    >
                        {testHidden ? "▶" : "Hide"}
                    </button>
                    <button
                        type="button"
                        className="test-icon-button"
                        onClick={toggleFullscreen}
                        aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
                        title={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
                    >
                        {isFullscreen ? <FiMinimize /> : <FiMaximize />}
                    </button>
                </div>
            </header>

            {fullscreenError ? (
                <p className="reading-error" role="alert">{fullscreenError}</p>
            ) : null}

            <div className="part-instructions" key={`part-${activePassage}`}>
                <strong>Part {activePassage + 1}</strong>
                <span>
                    {questionCounts[activePassage]
                        ? `Read the text and answer questions ${
                            (questionOffsets[activePassage] || 0) + 1
                        }–${
                            (questionOffsets[activePassage] || 0) +
                            questionCounts[activePassage]
                        }.`
                        : "Read the text and answer the questions."}
                </span>
            </div>

            <div className="reading-mobile-toggle" role="group" aria-label="Choose test pane">
                <button
                    type="button"
                    aria-pressed={mobilePane === "passage"}
                    onClick={() => setMobilePane("passage")}
                >
                    Passage
                </button>
                <button
                    type="button"
                    aria-pressed={mobilePane === "questions"}
                    onClick={() => setMobilePane("questions")}
                >
                    Questions
                </button>
            </div>

            <div className="container-blue">
                <div
                    className={`reading-half${mobilePane === "passage" ? " is-mobile-active" : ""}`}
                    ref={readingWrapRef}
                    onMouseUp={handleSelection}
                    onKeyUp={handleSelection}
                    onScroll={hideHighlightMenu}
                >
                    {highlightMenu.visible && highlightMenu.target === "reading"
                        ? renderHighlightToolbar()
                        : null}
                    {(passage?.imageUrl || passage?.imagePath) ? (
                        <img
                            className="reading-diagram-image"
                            src={passage.imageUrl || passage.imagePath}
                            alt={`Passage ${activePassage + 1} diagram`}
                        />
                    ) : null}
                    <div
                        className="reading-content"
                        ref={readingContentRef}
                        key={`reading-${activePassage}`}
                    />
                </div>

                <div
                    className="reading-splitter"
                    ref={splitterRef}
                    role="separator"
                    aria-label="Resize passage and questions"
                    aria-orientation="vertical"
                    aria-valuenow={Math.round(panelWidth)}
                    tabIndex={0}
                    onPointerDown={startResize}
                    onKeyDown={(event) => {
                        if (event.key === "ArrowLeft") setPanelWidth((width) => Math.max(32, width - 2));
                        if (event.key === "ArrowRight") setPanelWidth((width) => Math.min(68, width + 2));
                    }}
                />

                <section
                    className={`test-half${mobilePane === "questions" ? " is-mobile-active" : ""}`}
                    aria-label="Reading questions"
                    onFocusCapture={(event) => {
                        const anchor = event.target.closest("[data-question-index]");
                        if (anchor) setActiveQuestion(Number(anchor.dataset.questionIndex));
                    }}
                >
                    <div
                        className="question-scroll"
                        ref={questionWrapRef}
                        onMouseUp={handleSelection}
                        onKeyUp={handleSelection}
                        onScroll={hideHighlightMenu}
                    >
                        {highlightMenu.visible && highlightMenu.target === "questions"
                            ? renderHighlightToolbar()
                            : null}
                        <div
                            className="question-content"
                            ref={questionContentRef}
                            key={`questions-${activePassage}`}
                        >
                            {questionNodes}
                        </div>
                    </div>
                    <div className="question-panel-nav">
                        <span className="question-panel-nav__position">
                            Question {(questionOffsets[activePassage] || 0) + activeQuestion + 1}
                        </span>
                        <div>
                            <button
                                type="button"
                                className="test-icon-button"
                                onClick={() => moveQuestion(-1)}
                                disabled={activePassage === 0 && activeQuestion === 0}
                                aria-label="Previous question"
                            >
                                ‹
                            </button>
                            <button
                                type="button"
                                className="test-icon-button"
                                onClick={() => moveQuestion(1)}
                                disabled={
                                    activePassage === questionCounts.length - 1 &&
                                    activeQuestion >= (questionCounts[activePassage] || 1) - 1
                                }
                                aria-label="Next question"
                            >
                                ›
                            </button>
                        </div>
                    </div>
                </section>
            </div>

            <nav className="reading-bottom-bar" aria-label="Reading test navigation">
                <StudentTestNavigation
                    moduleName="Reading"
                    parts={test.passages.map((item, passageIndex) => ({
                        count: questionCounts[passageIndex] || 0,
                        answered: getAnsweredCount(passageIndex),
                        answers: userAnswers[passageIndex] || [],
                        startNumber: (questionOffsets[passageIndex] || 0) + 1,
                    }))}
                    activePart={activePassage}
                    activeQuestion={activeQuestion}
                    reviewFlags={reviewFlags}
                    onSelectPart={(passageIndex) => {
                        setActivePassage(passageIndex);
                        setActiveQuestion(0);
                    }}
                    onSelectQuestion={navigateToQuestion}
                    onToggleReview={toggleReviewFlag}
                    onMoveQuestion={moveQuestion}
                />

                <div className="reading-bottom-actions">
                    {scoreSaveError ? (
                        <span className="reading-error" role="alert">{scoreSaveError}</span>
                    ) : null}
                    {scoreResult ? (
                        <button
                            type="button"
                            className="reading-score-summary"
                            onClick={() => setIsResultModalOpen(true)}
                        >
                            Score <strong>{displayedScore}/{scoreResult.totalQuestions}</strong>
                            {Number(scoreResult.academicBand) >= 7 ? (
                                <span className="reading-confetti" aria-hidden="true">
                                    {Array.from({ length: 14 }, (_, index) => <i key={index} />)}
                                </span>
                            ) : null}
                        </button>
                    ) : null}
                    {hasChecked ? (
                        <button type="button" className="submit-btn submit-btn--secondary" onClick={retryAnswers}>
                            Retry
                        </button>
                    ) : (
                        <button
                            type="button"
                            className="submit-btn"
                            onClick={handleSubmit}
                            disabled={savingScore}
                        >
                            {savingScore ? "Saving..." : "Check Answers"}
                        </button>
                    )}
                    {completedResult && !isResultModalOpen ? (
                        <button
                            type="button"
                            className="submit-btn submit-btn--secondary"
                            onClick={() => setIsResultModalOpen(true)}
                        >
                            View results
                        </button>
                    ) : null}
                </div>
            </nav>

            {testHidden ? (
                <div className="reading-hidden-overlay" role="dialog" aria-modal="false" aria-label="Test hidden">
                    <p>Test content is hidden.</p>
                    <button
                        type="button"
                        className="submit-btn"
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
                    eyebrow="Reading Completed"
                    title="Your reading result is ready"
                    description="Test tugagandan keyin natija shu yerning ustida bitta oynada ko‘rsatiladi."
                    statusText={
                        savingScore
                            ? "Natija accountingizga saqlanmoqda."
                            : scoreResult?.hasAnswerKey
                                ? "Natija accountingizga saqlandi va batafsil review tayyor."
                                : "Bu test uchun answer key topilmadi, shuning uchun faqat mavjud hisob ko‘rsatildi."
                    }
                    onClose={() => setIsResultModalOpen(false)}
                    primaryActionTo="/account"
                    primaryActionLabel="Open Result Center"
                    secondaryActionTo="/read"
                    secondaryActionLabel="Take Another Reading Test"
                    comparison={comparison}
                />
            ) : null}

            {showResolvingPrompt ? (
                <ResolvingPrompt
                    onYes={() =>
                        (() => {
                            setShowResolvingPrompt(false);
                            navigate(
                                `/reading/${testId}?mode=resolving&solvingAttemptId=${savedResultId}${homeworkId ? `&homeworkId=${encodeURIComponent(homeworkId)}` : ""}`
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

export default ReadingForm;
