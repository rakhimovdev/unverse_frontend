import { useCallback, useEffect, useRef, useState } from "react";

import axios from "../../Api/Axios";
import {
    buildQuestionHtml,
    parseMcqOptions,
} from "../../utils/mcq";
import {
    getReadingImportWarnings,
    prepareReadingImport,
} from "../../utils/importedTest";
import { renderHtmlWithQuestionTokens } from "../../utils/questionMarkup";
import ImportTools from "../../components/ImportTools/ImportTools";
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

/* ================= PREVIEW ================= */

function Preview({ passage, testName, answers = [], onAnswersChange }) {
    const html = passage.testText || "";

    const renderQuestionHTML = () => {
        return renderHtmlWithQuestionTokens({
            html,
            parseToken,
            rootKey: "preview-question",
            renderToken: ({ parsed, currentIndex, key }) => {
                if (parsed.kind === "input") {
                    return (
                        <span key={key} className="question-completion-gap">
                            {formatWordLimit(parsed) ? (
                                <small className="question-word-limit">
                                    {formatWordLimit(parsed)}
                                </small>
                            ) : null}
                            <input
                                value={answers[currentIndex] || ""}
                                onChange={(e) => {
                                    const copy = [...answers];
                                    copy[currentIndex] = e.target.value;
                                    onAnswersChange(copy);
                                }}
                            />
                        </span>
                    );
                }

                if (parsed.kind === "multi") {
                    const selected = splitMultiValue(answers[currentIndex]);
                    return (
                        <span key={key} className="preview-multi">
                            {parsed.options.map((opt, optIndex) => {
                                const checked = selected.some(
                                    (item) => item.toLowerCase() === opt.toLowerCase()
                                );
                                return (
                                    <label key={`multi-${currentIndex}-${optIndex}`}>
                                        <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={() => {
                                                const copy = [...answers];
                                                copy[currentIndex] = toggleMultiValue(
                                                    copy[currentIndex],
                                                    opt,
                                                    parsed.max || 2
                                                );
                                                onAnswersChange(copy);
                                            }}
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
                            html,
                            parseToken,
                            answers,
                            currentIndex,
                            matchingGroupKey: parsed.matchingGroupKey,
                        })
                        : [];
                    return (
                        <select
                            key={key}
                            value={answers[currentIndex] || ""}
                            onChange={(e) => {
                                const copy = [...answers];
                                copy[currentIndex] = e.target.value;
                                onAnswersChange(copy);
                            }}
                        >
                            {parsed.includeEmpty !== false && (
                                <option value=""></option>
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
                    return (
                        parsed.optionTexts ? (
                            <span key={key} className="mcq-options">
                                {parsed.options.map((opt, optIndex) => (
                                    <label
                                        key={`radio-${currentIndex}-${optIndex}`}
                                        className="mcq-option"
                                    >
                                        <input
                                            type="radio"
                                            name={`radio-${currentIndex}`}
                                            value={opt}
                                            checked={answers[currentIndex] === opt}
                                            onChange={(e) => {
                                                const copy = [...answers];
                                                copy[currentIndex] = e.target.value;
                                                onAnswersChange(copy);
                                            }}
                                        />
                                        <b className="mcq-letter">{opt}</b>
                                        <span className="mcq-text">
                                            {parsed.optionTexts[optIndex]}
                                        </span>
                                    </label>
                                ))}
                            </span>
                        ) : (
                            <span key={key}>
                                {parsed.options.map((opt, optIndex) => (
                                    <label key={`radio-${currentIndex}-${optIndex}`}>
                                        <input
                                            type="radio"
                                            name={`radio-${currentIndex}`}
                                            value={opt}
                                            style={{ marginRight: "6px" }}
                                            checked={answers[currentIndex] === opt}
                                            onChange={(e) => {
                                                const copy = [...answers];
                                                copy[currentIndex] = e.target.value;
                                                onAnswersChange(copy);
                                            }}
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
    };

    useEffect(() => {
        const defs = getQuestionDefs(html);
        if (answers.length === defs.length) return;

        const next = Array(defs.length)
            .fill("")
            .map((_, i) => answers[i] || "");
        onAnswersChange(next);
    }, [html, answers, onAnswersChange]);

    return (
        <div className="readingform-blue">
            <header className="reading-header">
                <h1>{testName}</h1>
                <div className="timer">⏱ 60:00</div>
            </header>

            <div className="container-blue">
                <div className="reading-half">
                    {(passage.imagePreview || passage.imageUrl || passage.imagePath) ? (
                        <img
                            className="reading-diagram-image"
                            src={
                                passage.imagePreview ||
                                passage.imageUrl ||
                                passage.imagePath
                            }
                            alt="Passage diagram"
                        />
                    ) : null}
                    <div dangerouslySetInnerHTML={{ __html: passage.readingText }} />
                </div>

                <div className="test-half">{renderQuestionHTML()}</div>
            </div>
        </div>
    );
}

function AiImportReview({
    pendingImport,
    testName,
    onConfirm,
    onCancel,
    onRetry,
    onUpdate,
}) {
    const questionTypeLabels = {
        mcq: "Multiple choice",
        checkbox: "Choose multiple answers",
        tfng: "True / False / Not Given",
        ynng: "Yes / No / Not Given",
        "matching-headings": "Matching headings",
        "matching-information": "Matching information",
        "matching-features": "Matching features",
        "matching-sentence-endings": "Matching sentence endings",
        sentence: "Sentence completion",
        summary: "Summary completion",
        "summary-with-list": "Summary completion with a list",
        note: "Note completion",
        table: "Table completion",
        "flow-chart": "Flow-chart completion",
        "diagram-label": "Diagram label",
        input: "Short answer",
        short: "Short answer",
    };

    return (
        <div className="ai-review-overlay">
            <section
                className="ai-review-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="ai-review-title"
            >
                <header className="ai-review-dialog__header">
                    <div>
                        <p className="ai-review-dialog__eyebrow">Import review</p>
                        <h2 id="ai-review-title">
                            {pendingImport.name || testName || "Untitled Reading test"}
                        </h2>
                        <p>
                            {pendingImport.importedPassageNumbers.length} of 3 passages
                            detected. Review the extracted passages, question fields,
                            and answer keys before loading them into the editor.
                        </p>
                    </div>
                </header>

                {pendingImport.warnings.length > 0 && (
                    <div className="ai-review-dialog__warnings" role="alert">
                        <strong>Review warnings</strong>
                        <ul>
                            {pendingImport.warnings.map((warning, index) => (
                                <li key={`${index}-${warning}`}>{warning}</li>
                            ))}
                        </ul>
                    </div>
                )}

                <div className="ai-review-passages">
                    {[1, 2, 3].map((passageNumber) => {
                        const passage = pendingImport.passages.find(
                            (item) => Number(item.passageNumber) === passageNumber
                        );
                        if (!passage) {
                            return (
                                <article
                                    className="ai-review-passage ai-review-passage--missing"
                                    key={passageNumber}
                                >
                                    <h3>Passage {passageNumber}</h3>
                                    <p>This passage was not returned by the importer.</p>
                                </article>
                            );
                        }

                        const questionDefinitions = getQuestionDefs(passage.testText);
                        const weightedQuestionCount = questionDefinitions.reduce(
                            (count, question) => count + (question.max || 1),
                            0
                        );
                        const unansweredCount = (passage.questions || []).filter(
                            (question) =>
                                question.value == null ||
                                String(question.value).trim() === ""
                        ).length;
                        const rawTypes = [
                            ...new Set(
                                [...String(passage.testText).matchAll(MARKER_REGEX)].map(
                                    ([, token]) => token.split(/[:|]/, 1)[0].toLowerCase()
                                )
                            ),
                        ];
                        const typeSummary = rawTypes
                            .map((type) => questionTypeLabels[type] || type)
                            .join(", ");

                        return (
                            <article className="ai-review-passage" key={passageNumber}>
                                <header className="ai-review-passage__header">
                                    <h3>Passage {passageNumber}</h3>
                                    <ul>
                                        <li>{weightedQuestionCount} weighted questions</li>
                                        <li>{typeSummary || "No question types detected"}</li>
                                        {passage.sourcePages?.length > 0 && (
                                            <li>
                                                Source page(s): {passage.sourcePages.join(", ")}
                                            </li>
                                        )}
                                        <li>
                                            {unansweredCount
                                                ? `${unansweredCount} answer key field(s) missing`
                                                : "Answer keys present"}
                                        </li>
                                    </ul>
                                </header>
                                <div
                                    className="ai-review-passage__reading"
                                    dangerouslySetInnerHTML={{
                                        __html: passage.readingText || "",
                                    }}
                                />
                                <label className="ai-review-passage__editor-label">
                                    Editable passage text (HTML)
                                    <textarea
                                        value={passage.readingText || ""}
                                        onChange={(event) =>
                                            onUpdate(
                                                passageNumber,
                                                "readingText",
                                                event.target.value
                                            )
                                        }
                                    />
                                </label>
                                <div className="ai-review-passage__questions">
                                    {renderHtmlWithQuestionTokens({
                                        html: passage.testText || "",
                                        parseToken,
                                        rootKey: `ai-review-${passageNumber}`,
                                        renderToken: ({ parsed, key }) => (
                                            <span
                                                className="ai-review-question-token"
                                                key={key}
                                            >
                                                {parsed.kind === "input"
                                                    ? "________"
                                                    : (parsed.options || []).join(" / ") ||
                                                        "Answer field"}
                                            </span>
                                        ),
                                    })}
                                </div>
                                <label className="ai-review-passage__editor-label">
                                    Editable question HTML
                                    <textarea
                                        value={passage.testText || ""}
                                        onChange={(event) =>
                                            onUpdate(
                                                passageNumber,
                                                "testText",
                                                event.target.value
                                            )
                                        }
                                    />
                                </label>
                                {(passage.questions || []).length > 0 && (
                                    <div className="ai-review-passage__answers">
                                        <strong>Extracted answers</strong>
                                        {(passage.questions || []).map(
                                            (question, questionIndex) => (
                                                <label
                                                    key={`answer-${passageNumber}-${questionIndex}`}
                                                >
                                                    Field {questionIndex + 1}
                                                    <input
                                                        value={question.value || ""}
                                                        placeholder="Missing answer"
                                                        onChange={(event) =>
                                                            onUpdate(
                                                                passageNumber,
                                                                "answer",
                                                                event.target.value,
                                                                questionIndex
                                                            )
                                                        }
                                                    />
                                                </label>
                                            )
                                        )}
                                    </div>
                                )}
                            </article>
                        );
                    })}
                </div>

                <footer className="ai-review-dialog__actions">
                    <button type="button" onClick={onCancel}>
                        Cancel and choose another file
                    </button>
                    <button type="button" onClick={onRetry}>
                        Retry analysis
                    </button>
                    <button
                        className="ai-review-dialog__confirm"
                        type="button"
                        onClick={onConfirm}
                    >
                        Load extraction into editor
                    </button>
                </footer>
            </section>
        </div>
    );
}

/* ================= MAIN ================= */

const emptyPassage = {
    readingText: "",
    testText: "",
    sourcePassageText: "",
    sourceQuestionsText: "",
    answerSourceText: "",
    questions: [],
    imageFile: null,
    imagePreview: null,
};

const escapeEditorText = (value) =>
    String(value || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");

const plainTextToEditorHtml = (value) =>
    String(value || "")
        .replace(/\r\n?/g, "\n")
        .split("\n")
        .map((line) => `<p>${escapeEditorText(line)}</p>`)
        .join("");

const TOKEN_BUTTONS = [
    { key: "input", label: "Input", token: "[[input]]" },
    { key: "mc", label: "Multiple choice", token: "[[mc]]" },
    {
        key: "mcq",
        label: "MCQ (matnli)",
        token: "[[mcq:Variant A|Variant B|Variant C|Variant D]]",
    },
    { key: "checkbox2", label: "Checkbox (2)", token: "[[checkbox:2]]" },
    { key: "checkbox3", label: "Checkbox (3)", token: "[[checkbox:3]]" },
    { key: "matching", label: "Matching headings", token: "[[matching-headings]]" },
    {
        key: "matching-example",
        label: "Matching example",
        token: "[[matching-example:i|ii|iii:example=i]]",
    },
    {
        key: "matching-information",
        label: "Matching information",
        token: "[[matching-information:A|B|C|D|E:reusable]]",
    },
    {
        key: "matching-features",
        label: "Matching features",
        token: "[[matching-features:A|B|C|D|E:reusable]]",
    },
    {
        key: "matching-endings",
        label: "Matching sentence endings",
        token: "[[matching-sentence-endings:A|B|C|D:once]]",
    },
    { key: "tfng", label: "T/F/NG", token: "[[tfng]]" },
    { key: "short", label: "Short answer", token: "[[short]]" },
    { key: "note", label: "Note completion (2 words)", token: "[[note:words=2]]" },
    { key: "sentence", label: "Sentence completion", token: "[[sentence]]" },
    { key: "table", label: "Table completion", token: "[[table]]" },
    { key: "diagram", label: "Diagram label", token: "[[diagram-label]]" },
    {
        key: "diagram-select",
        label: "Diagram label (select)",
        token: "[[diagram-label:A|B|C|D|E]]",
    },
    { key: "flow", label: "Flow-chart completion", token: "[[flow-chart]]" },
    { key: "summary", label: "Summary completion", token: "[[summary]]" },
    {
        key: "summary-limit",
        label: "Summary (2 words)",
        token: "[[summary:words=2]]",
    },
    {
        key: "summary-list",
        label: "Summary (word list)",
        token: "[[summary-with-list:A|B|C|D]]",
    },
];

export default function CreateReadingTest() {
    const [testName, setTestName] = useState("");
    const [audience, setAudience] = useState("regular");
    const [activePassage, setActivePassage] = useState(0);
    const [showPreview, setShowPreview] = useState(false);
    const [copiedKey, setCopiedKey] = useState(null);
    const [showAiReviewBanner, setShowAiReviewBanner] = useState(false);
    const [aiImportWarnings, setAiImportWarnings] = useState([]);
    const [pendingAiImport, setPendingAiImport] = useState(null);
    const [blockStatuses, setBlockStatuses] = useState(["Empty", "Empty", "Empty"]);
    const [blockErrors, setBlockErrors] = useState(["", "", ""]);
    const [blockWarnings, setBlockWarnings] = useState(["", "", ""]);
    const [needsAnswerNumbers, setNeedsAnswerNumbers] = useState([[], [], []]);
    const [questionNumbersByPassage, setQuestionNumbersByPassage] = useState([[], [], []]);
    const [saveError, setSaveError] = useState("");
    const retryAiImportRef = useRef(null);
    const registerAiImportRetry = useCallback((retry) => {
        retryAiImportRef.current = retry;
    }, []);

    const [passages, setPassages] = useState([
        { ...emptyPassage },
        { ...emptyPassage },
        { ...emptyPassage },
    ]);

    const editorRef = useRef(null);
    const questionEditorRef = useRef(null);

    const [toolbar, setToolbar] = useState(null);
    const [toolbarPos, setToolbarPos] = useState({
        top: 0,
        left: 0,
    });

    const current = passages[activePassage];

    /* ================= ENTER FIX ================= */

    const handleEnter = (e) => {
        if (e.key === "Enter") {
            e.preventDefault();

            const sel = window.getSelection();
            if (!sel.rangeCount) return;

            const range = sel.getRangeAt(0);
            const br = document.createElement("br");

            range.insertNode(br);
            range.setStartAfter(br);
            range.setEndAfter(br);

            sel.removeAllRanges();
            sel.addRange(range);
        }
    };

    /* ================= SHORTCUTS ================= */

    const handleKeyDown = (e) => {
        if (e.ctrlKey && e.key === "b") {
            e.preventDefault();
            applyFormat("bold");
        }

        if (e.key === "Enter") {
            handleEnter(e);
        }
    };

    /* ================= SELECT ================= */

    const handleSelect = () => {
        setTimeout(() => {
            const sel = window.getSelection();
            if (!sel.rangeCount) return;

            const range = sel.getRangeAt(0);

            if (range.collapsed) {
                setToolbar(null);
                return;
            }

            const rect = range.getBoundingClientRect();

            setToolbar(true);

            setToolbarPos({
                top: rect.top - 40,
                left: rect.left,
            });
        }, 0);
    };

    /* ================= APPLY FORMAT ================= */

    const applyFormat = (type) => {
        const sel = window.getSelection();
        if (!sel.rangeCount) return;

        const range = sel.getRangeAt(0);
        const span = document.createElement("span");

        if (type === "bold") span.className = "highlight-bold";
        if (type === "large") span.className = "highlight-large";

        span.appendChild(range.extractContents());
        range.insertNode(span);

        sel.removeAllRanges();

        setToolbar(null);
    };

    /* ================= REMOVE FORMAT ================= */

    const removeFormat = () => {
        const sel = window.getSelection();
        if (!sel.rangeCount) return;

        const range = sel.getRangeAt(0);
        let node = range.commonAncestorContainer;

        if (node.nodeType === 3) node = node.parentNode;

        if (
            node.classList &&
            (node.classList.contains("highlight-bold") ||
                node.classList.contains("highlight-large"))
        ) {
            const parent = node.parentNode;

            while (node.firstChild) {
                parent.insertBefore(node.firstChild, node);
            }

            parent.removeChild(node);
        }

        setToolbar(null);
    };

    /* ================= SAVE ================= */

    const saveCurrentPassage = () => {
        setPassages((prev) => {
            const copy = [...prev];
            const html = questionEditorRef.current?.innerHTML || "";
            const existingQuestions = copy[activePassage]?.questions || [];
            const passageHtml = editorRef.current?.innerHTML || "";

            copy[activePassage] = {
                ...copy[activePassage],
                readingText: passageHtml,
                testText: html,
                sourcePassageText:
                    editorRef.current?.innerText ?? editorRef.current?.textContent ?? "",
                sourceQuestionsText:
                    questionEditorRef.current?.innerText ?? questionEditorRef.current?.textContent ?? "",
                questions: syncQuestions(html, existingQuestions),
            };

            return copy;
        });
    };

    useEffect(() => {
        if (
            editorRef.current &&
            editorRef.current.innerHTML !== current.readingText
        ) {
            editorRef.current.innerHTML = current.readingText;
        }
        if (
            questionEditorRef.current &&
            questionEditorRef.current.innerHTML !== current.testText
        ) {
            questionEditorRef.current.innerHTML = current.testText;
        }
    }, [activePassage, current.readingText, current.testText]);

    const syncQuestions = (html, existingQuestions = []) => {
        const defs = getQuestionDefs(html);
        return defs.map((def, i) => ({
            value: existingQuestions[i]?.value || "",
            type: def.type,
        }));
    };

    const getPassageSource = (index) => {
        const passage = passages[index] || emptyPassage;
        if (index === activePassage) {
            return {
                passageText: editorRef.current?.innerText ?? editorRef.current?.textContent ?? "",
                questionsText: questionEditorRef.current?.innerText ?? questionEditorRef.current?.textContent ?? "",
            };
        }
        return {
            passageText: passage.sourcePassageText ?? passage.readingText ?? "",
            questionsText: passage.sourceQuestionsText ?? passage.testText ?? "",
        };
    };

    const processPassage = async (index) => {
        const source = getPassageSource(index);
        if (!source.passageText.trim() || !source.questionsText.trim()) {
            setBlockErrors((previous) =>
                previous.map((error, itemIndex) =>
                    itemIndex === index
                        ? "Passage text and question text are both required."
                        : error
                )
            );
            setBlockStatuses((previous) =>
                previous.map((status, itemIndex) => itemIndex === index ? "Error" : status)
            );
            return false;
        }
        setBlockStatuses((previous) =>
            previous.map((status, itemIndex) => itemIndex === index ? "Processing" : status)
        );
        setBlockErrors((previous) =>
            previous.map((error, itemIndex) => itemIndex === index ? "" : error)
        );
        setBlockWarnings((previous) =>
            previous.map((warning, itemIndex) => itemIndex === index ? "" : warning)
        );
        try {
            const { data } = await axios.post("/admin/tests/import-block", {
                testType: "reading",
                partIndex: index + 1,
                passageText: source.passageText,
                questionsText: source.questionsText,
                answersText: passages[index]?.answerSourceText || "",
            });
            setPassages((previous) =>
                previous.map((passage, itemIndex) => {
                    if (itemIndex !== index) return passage;
                    const questions = syncQuestions(data.questionsHtml).map((question, questionIndex) => ({
                        ...question,
                        value: data.answers?.[questionIndex]?.value || "",
                    }));
                    return {
                        ...passage,
                        readingText: plainTextToEditorHtml(data.passageText),
                        testText: data.questionsHtml,
                        sourcePassageText: data.passageText,
                        sourceQuestionsText: data.questionsHtml,
                        questions,
                    };
                })
            );
            setNeedsAnswerNumbers((previous) =>
                previous.map((numbers, itemIndex) =>
                    itemIndex === index ? data.needsAnswerNumbers || [] : numbers
                )
            );
            setQuestionNumbersByPassage((previous) =>
                previous.map((numbers, itemIndex) =>
                    itemIndex === index ? data.questionNumbers || [] : numbers
                )
            );
            setBlockStatuses((previous) =>
                previous.map((status, itemIndex) => itemIndex === index ? "Done" : status)
            );
            setBlockWarnings((previous) =>
                previous.map((warning, itemIndex) =>
                    itemIndex === index ? (data.warnings || []).join(" ") : warning
                )
            );
            return true;
        } catch (error) {
            const message =
                error.response?.data?.message ||
                error.response?.data?.error ||
                error.message ||
                "AI import failed.";
            setBlockErrors((previous) =>
                previous.map((item, itemIndex) => itemIndex === index ? message : item)
            );
            setBlockStatuses((previous) =>
                previous.map((status, itemIndex) => itemIndex === index ? "Error" : status)
            );
            setBlockWarnings((previous) =>
                previous.map((warning, itemIndex) => itemIndex === index ? "" : warning)
            );
            return false;
        }
    };

    const importAllPassages = async () => {
        const readyIndices = passages
            .map((_, index) => index)
            .filter((index) => {
                const source = getPassageSource(index);
                return source.passageText.trim() && source.questionsText.trim();
            });
        let nextIndex = 0;
        await Promise.all(
            Array.from({ length: Math.min(3, readyIndices.length) }, async () => {
                while (nextIndex < readyIndices.length) {
                    const index = readyIndices[nextIndex];
                    nextIndex += 1;
                    await processPassage(index);
                }
            })
        );
    };

    const handlePassageEditorInput = () => {
        const readingText = editorRef.current?.innerHTML || "";
        const testText = questionEditorRef.current?.innerHTML || "";
        const sourcePassageText =
            editorRef.current?.innerText ?? editorRef.current?.textContent ?? "";
        const sourceQuestionsText =
            questionEditorRef.current?.innerText ?? questionEditorRef.current?.textContent ?? "";
        setPassages((previous) =>
            previous.map((passage, index) =>
                index === activePassage
                    ? {
                        ...passage,
                        readingText,
                        testText,
                        sourcePassageText,
                        sourceQuestionsText,
                        questions: syncQuestions(testText, passage.questions),
                    }
                    : passage
            )
        );
        setBlockStatuses((previous) =>
            previous.map((status, index) =>
                index === activePassage
                    ? sourcePassageText.trim() && sourceQuestionsText.trim() ? "Ready" : "Empty"
                    : status
            )
        );
        setBlockErrors((previous) =>
            previous.map((error, index) => index === activePassage ? "" : error)
        );
        setBlockWarnings((previous) =>
            previous.map((warning, index) => index === activePassage ? "" : warning)
        );
    };

    const handlePassageTextExtract = (text, target) => {
        const editorHtml = plainTextToEditorHtml(text);
        setPassages((previous) =>
            previous.map((passage, index) =>
                index !== activePassage
                    ? passage
                    : target === "passage"
                        ? {
                            ...passage,
                            readingText: editorHtml,
                            sourcePassageText: text,
                        }
                        : {
                            ...passage,
                            testText: editorHtml,
                            sourceQuestionsText: text,
                        }
            )
        );
        setBlockStatuses((previous) =>
            previous.map((status, index) =>
                index === activePassage
                    ? (target === "passage"
                        ? Boolean(text.trim() && getPassageSource(index).questionsText.trim())
                        : Boolean(getPassageSource(index).passageText.trim() && text.trim()))
                        ? "Ready"
                        : "Empty"
                    : status
            )
        );
        setBlockErrors((previous) =>
            previous.map((error, index) => index === activePassage ? "" : error)
        );
        setBlockWarnings((previous) =>
            previous.map((warning, index) => index === activePassage ? "" : warning)
        );
    };

    const handleAiFileImport = (json, passedWarnings = []) => {
        const {
            passages: imported,
            warnings: importWarnings,
            importedCount,
        } = prepareReadingImport(json);

        if (!importedCount) {
            throw new Error("AI javobida passage topilmadi.");
        }

        const nextPassages = [...passages];
        const importedPassageNumbers = new Set();
        imported.forEach((passage) => {
            const passageIndex = Number(passage.passageNumber) - 1;
            if (!Number.isInteger(passageIndex) || passageIndex < 0 || passageIndex > 2) {
                throw new Error(
                    `AI natijasidagi Passage ${passage.passageNumber} raqami noto'g'ri.`
                );
            }
            if (importedPassageNumbers.has(passageIndex)) {
                throw new Error(
                    `AI natijasida Passage ${passageIndex + 1} bir necha marta qaytdi.`
                );
            }
            importedPassageNumbers.add(passageIndex);
            nextPassages[passageIndex] = {
                ...nextPassages[passageIndex],
                ...passage,
                passageNumber: passageIndex + 1,
                keepInTest: true,
                questions: syncQuestions(passage.testText, passage.questions),
            };
        });
        const warnings = [
            ...new Set([
                ...importWarnings,
                ...(Array.isArray(passedWarnings)
                    ? passedWarnings.filter(
                        (warning) =>
                            typeof warning === "string" && warning.trim()
                    )
                    : []),
                ...getReadingImportWarnings(nextPassages),
            ]),
        ].filter(
            (warning) => typeof warning === "string" && warning.trim()
        );

        setPendingAiImport({
            name: json?.name || "",
            passages: imported,
            nextPassages,
            importedPassageNumbers: [...importedPassageNumbers],
            warnings,
        });
    };

    const confirmAiImport = () => {
        if (!pendingAiImport) return;
        setPassages(
            pendingAiImport.nextPassages.map((passage) => ({
                ...passage,
                questions: syncQuestions(passage.testText, passage.questions),
            }))
        );
        setAiImportWarnings(pendingAiImport.warnings);
        setActivePassage(pendingAiImport.importedPassageNumbers[0] - 1);
        if (pendingAiImport.name) setTestName(pendingAiImport.name);
        setShowAiReviewBanner(true);
        setShowPreview(true);
        setPendingAiImport(null);
    };

    const updatePendingAiImport = (
        passageNumber,
        field,
        value,
        questionIndex
    ) => {
        setPendingAiImport((previous) => {
            if (!previous) return previous;
            const passages = previous.passages.map((passage) => {
                if (Number(passage.passageNumber) !== passageNumber) return passage;
                if (field === "answer") {
                    const questions = (passage.questions || []).map(
                        (question, index) =>
                            index === questionIndex
                                ? { ...question, value }
                                : question
                    );
                    return { ...passage, questions };
                }
                return { ...passage, [field]: value };
            });
            const nextPassages = previous.nextPassages.map((passage) => {
                if (Number(passage.passageNumber) !== passageNumber) return passage;
                if (field === "answer") {
                    const questions = (passage.questions || []).map(
                        (question, index) =>
                            index === questionIndex
                                ? { ...question, value }
                                : question
                    );
                    return { ...passage, questions };
                }
                return { ...passage, [field]: value };
            });
            return { ...previous, passages, nextPassages };
        });
    };

    const addImportedQuestions = (importedQuestions, importedAnswers) => {
        if (
            !questionEditorRef.current ||
            !importedQuestions.questions.length
        ) {
            return;
        }

        const oldQuestionCount = getQuestionDefs(
            questionEditorRef.current.innerHTML
        ).length;
        const appendedHtml = buildQuestionHtml(importedQuestions);
        const updatedHtml = `${questionEditorRef.current.innerHTML}${appendedHtml}`;
        questionEditorRef.current.innerHTML = updatedHtml;

        setPassages((prev) => {
            const copy = [...prev];
            const existing = copy[activePassage];
            const questions = syncQuestions(updatedHtml, existing.questions);

            importedQuestions.questions.forEach((question, index) => {
                const answer = importedAnswers[question.number];
                if (answer) {
                    questions[oldQuestionCount + index].value = answer;
                }
            });

            copy[activePassage] = {
                ...existing,
                testText: updatedHtml,
                sourceQuestionsText:
                    questionEditorRef.current?.innerText ??
                    questionEditorRef.current?.textContent ??
                    "",
                questions,
            };
            return copy;
        });
        const source = getPassageSource(activePassage);
        setBlockStatuses((previous) =>
            previous.map((status, index) =>
                index === activePassage
                    ? source.passageText.trim() && source.questionsText.trim()
                        ? "Ready"
                        : "Empty"
                    : status
            )
        );
    };

    const handlePassageImageChange = (event) => {
        const imageFile = event.target.files?.[0] || null;
        if (!imageFile) return;
        if (!["image/png", "image/jpeg", "image/webp"].includes(imageFile.type)) {
            alert("Diagramma uchun PNG, JPEG yoki WebP fayl tanlang.");
            event.target.value = "";
            return;
        }
        setPassages((previous) => {
            const next = [...previous];
            const priorPreview = next[activePassage]?.imagePreview;
            if (priorPreview?.startsWith("blob:")) URL.revokeObjectURL(priorPreview);
            next[activePassage] = {
                ...next[activePassage],
                imageFile,
                imagePreview: URL.createObjectURL(imageFile),
            };
            return next;
        });
    };

    const buildPassagesForSave = () =>
        passages.map((p, i) => {
            if (i !== activePassage) return p;

            const html = questionEditorRef.current?.innerHTML || "";
            return {
                ...p,
                readingText: editorRef.current.innerHTML,
                testText: html,
                questions: syncQuestions(html, p.questions),
            };
        });

    const handleSave = async () => {
        setSaveError("");
        const allPassages = buildPassagesForSave();
        if (!testName.trim()) {
            setSaveError("Test name is required.");
            return;
        }
        if (allPassages.length !== 3) {
            setSaveError(
                `The test has ${allPassages.length} passages; exactly 3 are required.`
            );
            return;
        }
        const payloadPassages = allPassages;
        const validationWarnings = getReadingImportWarnings(payloadPassages);
        if (validationWarnings.length > 0) {
            setSaveError(
                `The test is incomplete and was not saved:\n${validationWarnings
                    .map((warning) => `• ${warning}`)
                    .join("\n")}`
            );
            return;
        }
        const unansweredCount = payloadPassages.reduce(
            (total, passage) =>
                total +
                (passage.questions || []).filter(
                    (question) =>
                        question.value == null ||
                        String(question.value).trim() === ""
                ).length,
            0
        );
        if (unansweredCount > 0) {
            setSaveError(
                `The test has ${unansweredCount} unanswered question(s). Add the answer key before saving.`
            );
            return;
        }

        setPassages(allPassages);

        const hasPassageImages = payloadPassages.some((passage) => passage.imageFile);
        try {
            if (hasPassageImages) {
                const formData = new FormData();
                formData.append("name", testName);
                formData.append("mode", "full");
                formData.append("audience", audience);
                formData.append(
                    "passages",
                    JSON.stringify(
                        payloadPassages.map(({ imageFile, imagePreview, ...passage }) => passage)
                    )
                );
                payloadPassages.forEach((passage, index) => {
                    if (passage.imageFile) {
                        formData.append(`imagePassage${index}`, passage.imageFile);
                    }
                });
                await axios.post("/test/upload", formData);
            } else {
                await axios.post("/test/upload", {
                    name: testName,
                    passages: payloadPassages,
                    audience,
                });
            }
            alert("Saved");
        } catch (error) {
            setSaveError(
                error.response?.data?.error ||
                error.response?.data?.message ||
                error.message ||
                "The Reading test could not be saved."
            );
        }
    };

    const handleAnswersChange = (nextAnswers) => {
        setPassages((prev) => {
            const copy = [...prev];
            const html = copy[activePassage]?.testText || "";
            const defs = getQuestionDefs(html);
            const questions = defs.map((def, i) => ({
                value: nextAnswers[i] || "",
                type: def.type,
            }));

            copy[activePassage] = {
                ...copy[activePassage],
                questions,
            };

            return copy;
        });
        setNeedsAnswerNumbers((previous) =>
            previous.map((numbers, index) =>
                index === activePassage
                    ? numbers.filter((number) => {
                        const questionIndex = questionNumbersByPassage[index].indexOf(number);
                        return questionIndex < 0 || !String(nextAnswers[questionIndex] || "").trim();
                    })
                    : numbers
            )
        );
    };

    const copyToken = async (token, key) => {
        try {
            if (navigator.clipboard && window.isSecureContext) {
                await navigator.clipboard.writeText(token);
            } else {
                const textarea = document.createElement("textarea");
                textarea.value = token;
                textarea.setAttribute("readonly", "");
                textarea.style.position = "fixed";
                textarea.style.top = "-9999px";
                textarea.style.left = "-9999px";
                document.body.appendChild(textarea);
                textarea.select();
                document.execCommand("copy");
                document.body.removeChild(textarea);
            }

            setCopiedKey(key);
            setTimeout(() => setCopiedKey(null), 1000);
        } catch (err) {
            setCopiedKey(null);
        }
    };

    /* ================= UI ================= */

    return (
        <div className="create-test-container">
            <h1>IELTS Reading Test Creator</h1>

            {/* PASSAGE TABS */}
            <div className="passage-tools">
                <div className="passage-tabs">
                    {passages.map((passage, i) => (
                        <div className="passage-tab" key={i}>
                            <button
                                className={i === activePassage ? "active" : ""}
                                onClick={() => {
                                    saveCurrentPassage();
                                    setActivePassage(i);
                                }}
                            >
                                Passage {i + 1}
                            </button>
                            <span
                                className={`block-import-status block-import-status--${blockStatuses[i].toLowerCase()}`}
                                title={blockErrors[i] || blockWarnings[i] || undefined}
                            >
                                {blockStatuses[i]}
                            </span>
                            {needsAnswerNumbers[i].length > 0 && (
                                <span className="block-import-needs-answer">
                                    Needs answer: {needsAnswerNumbers[i].join(", ")}
                                </span>
                            )}
                            {blockStatuses[i] === "Error" && (
                                <button
                                    type="button"
                                    className="block-import-retry"
                                    onClick={(event) => {
                                        event.stopPropagation();
                                        processPassage(i);
                                    }}
                                    disabled={blockStatuses.includes("Processing")}
                                >
                                    Retry
                                </button>
                            )}
                            {passages.length > 3 && (
                                <label>
                                    <input
                                        type="checkbox"
                                        checked={passage.keepInTest !== false}
                                        onChange={(event) =>
                                            setPassages((previous) =>
                                                previous.map((item, index) =>
                                                    index === i
                                                        ? {
                                                            ...item,
                                                            keepInTest: event.target.checked,
                                                        }
                                                        : item
                                                )
                                            )
                                        }
                                        aria-label={`Include Passage ${i + 1} in test`}
                                    />
                                    Keep
                                </label>
                            )}
                        </div>
                    ))}
                </div>

                <div className="token-buttons">
                    <span className="token-label">Tokens:</span>
                    {TOKEN_BUTTONS.map((item) => (
                        <button
                            key={item.key}
                            className={copiedKey === item.key ? "copied" : ""}
                            onClick={() => copyToken(item.token, item.key)}
                            title={item.token}
                            type="button"
                        >
                            {item.label}
                        </button>
                    ))}
                </div>
            </div>

            <ImportTools
                module="reading"
                onTextImport={addImportedQuestions}
                onFileImport={handleAiFileImport}
                onRetryReady={registerAiImportRetry}
                onTextExtract={handlePassageTextExtract}
                answersText={current.answerSourceText || ""}
                onAnswersTextChange={(answerSourceText) =>
                    setPassages((previous) =>
                        previous.map((passage, index) =>
                            index === activePassage
                                ? { ...passage, answerSourceText }
                                : passage
                        )
                    )
                }
                onAiImport={() => processPassage(activePassage)}
                onImportAll={importAllPassages}
                importAllDisabled={passages.some((_, index) => {
                    const source = getPassageSource(index);
                    return !source.passageText.trim() || !source.questionsText.trim();
                })}
                aiImportDisabled={
                    !getPassageSource(activePassage).passageText.trim() ||
                    !getPassageSource(activePassage).questionsText.trim() ||
                    blockStatuses.includes("Processing")
                }
                isAiImporting={blockStatuses.includes("Processing")}
            />
            {blockErrors[activePassage] ? (
                <p className="ai-import-error" role="alert">
                    {blockErrors[activePassage]}
                </p>
            ) : null}
            {blockWarnings[activePassage] ? (
                <p className="block-import-warning" role="status">
                    AI import warning: {blockWarnings[activePassage]}
                </p>
            ) : null}
            {pendingAiImport && (
                <AiImportReview
                    pendingImport={pendingAiImport}
                    testName={testName}
                    onConfirm={confirmAiImport}
                    onCancel={() => setPendingAiImport(null)}
                    onRetry={() => {
                        setPendingAiImport(null);
                        retryAiImportRef.current?.();
                    }}
                    onUpdate={updatePendingAiImport}
                />
            )}

            {/* TEST NAME */}
            <div className="test-name-container">
                <label className="test-name-label">Test Name</label>

                <input
                    type="text"
                    className="test-name-input"
                    placeholder="Enter test name..."
                    value={testName}
                    onChange={(e) => setTestName(e.target.value)}
                />

                <label className="test-name-label">Test turi</label>
                <select
                    className="test-name-select"
                    value={audience}
                    onChange={(e) => setAudience(e.target.value)}
                >
                    <option value="regular">Oddiy test</option>
                    <option value="mooc">Mooc test uchun</option>
                </select>
            </div>

            {/* EDITORS */}
            <div className="split-screen">
                <div className="left">
                    <h3>Reading</h3>
                    <label className="passage-image-upload">
                        Diagram image
                        <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={handlePassageImageChange}
                        />
                    </label>
                    {current.imagePreview ? (
                        <img
                            className="passage-image-preview"
                            src={current.imagePreview}
                            alt={`Passage ${activePassage + 1} diagram`}
                        />
                    ) : null}

                    <div
                        ref={editorRef}
                        className="reading-editor"
                        contentEditable
                        onInput={handlePassageEditorInput}
                        onMouseUp={handleSelect}
                        onKeyDown={handleKeyDown}
                    />
                </div>

                <div className="right">
                    <h3>Questions</h3>

                    <div
                        ref={questionEditorRef}
                        className="question-editor"
                        contentEditable
                        onInput={handlePassageEditorInput}
                        onMouseUp={handleSelect}
                        onKeyDown={handleKeyDown}
                    />
                </div>
            </div>

            {/* TOOLBAR */}
            {toolbar && (
                <div className="selection-buttons" style={toolbarPos}>
                    <button
                        onMouseDown={(e) => {
                            e.preventDefault();
                            removeFormat();
                        }}
                    >
                        Oddiy
                    </button>

                    <button
                        onMouseDown={(e) => {
                            e.preventDefault();
                            applyFormat("bold");
                        }}
                    >
                        Bold
                    </button>

                    <button
                        onMouseDown={(e) => {
                            e.preventDefault();
                            applyFormat("large");
                        }}
                    >
                        Large
                    </button>
                </div>
            )}

            {/* ACTIONS */}
            <div className="actions">
                <button className="save-btn" onClick={handleSave}>
                    Save
                </button>

                <button
                    className="preview-btn"
                    onClick={() => {
                        saveCurrentPassage();
                        setShowPreview(!showPreview);
                    }}
                >
                    Preview
                </button>
            </div>
            {saveError ? (
                <p className="ai-import-warning" role="alert">{saveError}</p>
            ) : null}

            {/* PREVIEW */}
            {showPreview && (
                <>
                    {showAiReviewBanner && (
                        <div className="ai-review-banner" role="status">
                            <p>AI natijasini tekshiring, keyin Save bosing</p>
                            {aiImportWarnings.length > 0 && (
                                <ul className="ai-review-warning-list">
                                    {aiImportWarnings.map((warning, index) => (
                                        <li key={`${index}-${warning}`}>
                                            {warning}
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    )}
                    <Preview
                        testName={testName}
                        passage={current}
                        answers={current.questions?.map((q) => q.value) || []}
                        onAnswersChange={handleAnswersChange}
                    />
                </>
            )}
        </div>
    );
}
