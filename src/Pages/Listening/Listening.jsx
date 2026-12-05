import React, { useEffect, useRef, useState } from "react";
import axios from "../../Api/Axios";
import { buildQuestionHtml, parseMcqOptions } from "../../utils/mcq";
import {
    getListeningImportWarnings,
    jsonToParts,
} from "../../utils/importedTest";
import ImportTools from "../../components/ImportTools/ImportTools";
import {
    formatWordLimit,
    getDisabledMatchingOptions,
    parseExtendedQuestionToken,
    parseWordLimit,
} from "../../utils/questionTokenSupport";
import "../../utils/questionMarkup.css";
import "./Listening.css";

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

const parseDimensionList = (rawValue, defaultUnit) => {
    if (!rawValue) return [];
    return rawValue
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean)
        .map((item) => {
            if (item.toLowerCase() === "auto") return "auto";
            const match = item.match(/^(\d+(?:\.\d+)?)(px|%|em|rem|vh|vw)?$/i);
            if (!match) return null;
            const value = match[1];
            const unit = match[2] || defaultUnit;
            return `${value}${unit}`;
        })
        .filter(Boolean);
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
        const parsed = parseToken(
            match[1],
            html.slice(0, match.index)
        );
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

const TOKEN_BUTTONS = [
    { key: "input", label: "Input", token: "[[input]]" },
    { key: "textarea", label: "Textarea", token: "[[textarea]]" },
    { key: "mc", label: "Multiple choice", token: "[[mc]]" },
    {
        key: "mcq",
        label: "MCQ (matnli)",
        token: "[[mcq:Variant A|Variant B|Variant C|Variant D]]",
    },
    { key: "multi", label: "Multi (choose 2)", token: "[[multi: A|B|C|D|E]]" },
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
    { key: "ynng", label: "Y/N/NG", token: "[[ynng]]" },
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
    { key: "summary-limit", label: "Summary (2 words)", token: "[[summary:words=2]]" },
    {
        key: "summary-list",
        label: "Summary (word list)",
        token: "[[summary-with-list:A|B|C|D]]",
    },
    { key: "select", label: "Select (A|B|C)", token: "[[select: A|B|C]]" },
];

const createEmptyPart = () => ({
    transcript: "",
    questionHtml: "",
    sourceQuestionsText: "",
    answerSourceText: "",
    questions: [],
    imageFile: null,
    imagePreview: null,
    audioFile: null,
});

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

const parseInlineStyle = (styleText) => {
    if (!styleText) return undefined;
    const style = {};
    styleText.split(";").forEach((chunk) => {
        const [rawKey, rawValue] = chunk.split(":");
        if (!rawKey || !rawValue) return;
        const key = rawKey
            .trim()
            .toLowerCase()
            .replace(/-([a-z])/g, (_, char) => char.toUpperCase());
        const value = rawValue.trim();
        if (key) {
            style[key] = value;
        }
    });
    return style;
};

const mapAttributesToProps = (attributes) => {
    const props = {};
    Array.from(attributes || []).forEach((attr) => {
        const name = attr.name.toLowerCase();
        const value = attr.value;

        if (name === "class") {
            props.className = value;
            return;
        }
        if (name === "for") {
            props.htmlFor = value;
            return;
        }
        if (name === "style") {
            const style = parseInlineStyle(value);
            if (style && Object.keys(style).length) {
                props.style = style;
            }
            return;
        }
        if (name === "colspan") {
            props.colSpan = Number(value) || value;
            return;
        }
        if (name === "rowspan") {
            props.rowSpan = Number(value) || value;
            return;
        }
        props[name] = value;
    });
    return props;
};

const VOID_TAGS = new Set([
    "area",
    "base",
    "br",
    "col",
    "embed",
    "hr",
    "img",
    "input",
    "link",
    "meta",
    "param",
    "source",
    "track",
    "wbr",
]);

function Preview({ html, answers, onAnswersChange }) {
    const renderTokenInput = (parsed, index) => {
        if (parsed.kind === "input") {
            return (
                <span key={`input-${index}`} className="question-completion-gap">
                    {formatWordLimit(parsed) ? (
                        <small className="question-word-limit">
                            {formatWordLimit(parsed)}
                        </small>
                    ) : null}
                    <input
                        type="text"
                        style={parsed.width ? { width: parsed.width } : undefined}
                        value={answers[index] || ""}
                        onChange={(e) => {
                            const copy = [...answers];
                            copy[index] = e.target.value;
                            onAnswersChange(copy);
                        }}
                    />
                </span>
            );
        }

        if (parsed.kind === "textarea") {
            return (
                <textarea
                    key={`textarea-${index}`}
                    rows={3}
                    style={parsed.width ? { width: parsed.width } : undefined}
                    value={answers[index] || ""}
                    onChange={(e) => {
                        const copy = [...answers];
                        copy[index] = e.target.value;
                        onAnswersChange(copy);
                    }}
                />
            );
        }

        if (parsed.kind === "multi") {
            const selected = splitMultiValue(answers[index]);
            return (
                <span key={`multi-${index}`} className="preview-multi">
                    {parsed.options.map((opt, optIndex) => {
                        const checked = selected.some(
                            (item) => item.toLowerCase() === opt.toLowerCase()
                        );
                        return (
                            <label key={`multi-${index}-${optIndex}`}>
                                <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => {
                                        const copy = [...answers];
                                        copy[index] = toggleMultiValue(
                                            copy[index],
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
                    currentIndex: index,
                    matchingGroupKey: parsed.matchingGroupKey,
                })
                : [];
            return (
                <select
                    key={`select-${index}`}
                    value={answers[index] || ""}
                    onChange={(e) => {
                        const copy = [...answers];
                        copy[index] = e.target.value;
                        onAnswersChange(copy);
                    }}
                >
                    {parsed.includeEmpty !== false && <option value=""></option>}
                    {parsed.options.map((opt, optIndex) => (
                        <option
                            key={`select-${index}-${optIndex}`}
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
                <span key={`example-${index}`} className="matching-example">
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
                    <span key={`radio-${index}`} className="mcq-options">
                        {parsed.options.map((opt, optIndex) => (
                            <label
                                key={`radio-${index}-${optIndex}`}
                                className="mcq-option"
                            >
                                <input
                                    type="radio"
                                    name={`radio-${index}`}
                                    value={opt}
                                    checked={answers[index] === opt}
                                    onChange={(e) => {
                                        const copy = [...answers];
                                        copy[index] = e.target.value;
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
                    <span key={`radio-${index}`}>
                        {parsed.options.map((opt, optIndex) => (
                            <label key={`radio-${index}-${optIndex}`}>
                                <input
                                    type="radio"
                                    name={`radio-${index}`}
                                    value={opt}
                                    checked={answers[index] === opt}
                                    onChange={(e) => {
                                        const copy = [...answers];
                                        copy[index] = e.target.value;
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
    };

    const renderWithTokens = () => {
        if (!html) return null;
        if (typeof window === "undefined" || !window.DOMParser) {
            return <span dangerouslySetInnerHTML={{ __html: html }} />;
        }

        const parser = new DOMParser();
        const doc = parser.parseFromString(`<div>${html}</div>`, "text/html");
        const root = doc.body.firstChild;
        if (!root) return null;

        let questionIndex = 0;

        const renderNode = (node, key) => {
            if (node.nodeType === 3) {
                const text = node.textContent || "";
                if (!text) return null;

                const regex = new RegExp(MARKER_REGEX);
                const parts = [];
                let lastIndex = 0;
                let match;

                while ((match = regex.exec(text))) {
                    if (match.index > lastIndex) {
                        parts.push(text.slice(lastIndex, match.index));
                    }

                    const parsed = parseToken(
                        match[1],
                        text.slice(0, match.index)
                    );
                    if (!parsed) {
                        parts.push(match[0]);
                    } else {
                        const currentIndex = questionIndex;
                        parts.push(renderTokenInput(parsed, currentIndex));
                        if (parsed.countQuestion !== false) questionIndex++;
                    }

                    lastIndex = match.index + match[0].length;
                }

                if (lastIndex < text.length) {
                    parts.push(text.slice(lastIndex));
                }

                return parts.filter((part) => part !== null);
            }

            if (node.nodeType === 1) {
                const tag = node.tagName.toLowerCase();
                const props = mapAttributesToProps(node.attributes);
                if (VOID_TAGS.has(tag)) {
                    return React.createElement(tag, { ...props, key });
                }
                const children = [];
                node.childNodes.forEach((child, idx) => {
                    const rendered = renderNode(child, `${key}-${idx}`);
                    if (Array.isArray(rendered)) {
                        children.push(...rendered);
                    } else if (rendered != null) {
                        children.push(rendered);
                    }
                });
                return React.createElement(tag, { ...props, key }, children);
            }

            return null;
        };

        return Array.from(root.childNodes).map((child, idx) =>
            renderNode(child, `root-${idx}`)
        );
    };

    return <div className="listening-preview">{renderWithTokens()}</div>;
}

function AnswerKey({ questions, onAnswersChange }) {
    const answers = questions.map((q) => q.value || "");

    if (!questions.length) {
        return <p className="answer-key-empty">Savollar yo'q.</p>;
    }

    return (
        <div className="listening-answer-key">
            <h4>Answer Key</h4>
            <div className="answer-key-list">
                {questions.map((q, index) => (
                    <label className="answer-key-row" key={`answer-${index}`}>
                        <span>Q{index + 1}</span>
                        <input
                            type="text"
                            value={answers[index]}
                            onChange={(e) => {
                                const next = [...answers];
                                next[index] = e.target.value;
                                onAnswersChange(next);
                            }}
                            placeholder={
                                q.type === "multi"
                                    ? "A,B"
                                    : q.type === "select"
                                        ? "A / B / C"
                                        : "Correct answer"
                            }
                        />
                    </label>
                ))}
            </div>
        </div>
    );
}

function ListeningTest() {
    const [title, setTitle] = useState("");
    const [audience, setAudience] = useState("regular");
    const [audioMode, setAudioMode] = useState("perPart");
    const [sharedAudioFile, setSharedAudioFile] = useState(null);
    const [activePart, setActivePart] = useState(0);
    const [parts, setParts] = useState(() =>
        Array.from({ length: 4 }, () => createEmptyPart())
    );
    const [tableConfig, setTableConfig] = useState({
        rows: 2,
        cols: 2,
        width: 100,
        height: 0,
        rowHeights: "",
        colWidths: "",
    });
    const [showPreview, setShowPreview] = useState(false);
    const [showAiReviewBanner, setShowAiReviewBanner] = useState(false);
    const [aiImportWarnings, setAiImportWarnings] = useState([]);
    const [copiedKey, setCopiedKey] = useState(null);
    const [saving, setSaving] = useState(false);
    const [formatToolbar, setFormatToolbar] = useState(null);
    const [textColor, setTextColor] = useState("#111827");
    const [blockStatuses, setBlockStatuses] = useState(["Empty", "Empty", "Empty", "Empty"]);
    const [blockErrors, setBlockErrors] = useState(["", "", "", ""]);
    const [needsAnswerNumbers, setNeedsAnswerNumbers] = useState([[], [], [], []]);
    const [questionNumbersByPart, setQuestionNumbersByPart] = useState([[], [], [], []]);

    const questionEditorRef = useRef(null);
    const formatRangeRef = useRef(null);

    const currentPart = parts[activePart] || createEmptyPart();

    const syncQuestions = (html, existingQuestions = []) => {
        const defs = getQuestionDefs(html);
        return defs.map((def, i) => ({
            value: existingQuestions[i]?.value || "",
            type: def.type,
        }));
    };

    useEffect(() => {
        if (
            questionEditorRef.current &&
            questionEditorRef.current.innerHTML !== currentPart.questionHtml
        ) {
            questionEditorRef.current.innerHTML = currentPart.questionHtml;
        }
    }, [currentPart.questionHtml]);

    const updatePart = (index, patch) => {
        setParts((prev) => {
            const next = [...prev];
            const current = next[index] || createEmptyPart();
            next[index] = { ...current, ...patch };
            return next;
        });
    };

    const saveCurrentPart = () => {
        const questionHtml = questionEditorRef.current?.innerHTML || "";
        updatePart(activePart, {
            questionHtml,
            sourceQuestionsText:
                questionEditorRef.current?.innerText ??
                questionEditorRef.current?.textContent ??
                "",
            questions: syncQuestions(questionHtml, currentPart.questions),
        });
    };

    const handleQuestionInput = () => {
        const html = questionEditorRef.current?.innerHTML || "";
        const sourceQuestionsText =
            questionEditorRef.current?.innerText ??
            questionEditorRef.current?.textContent ??
            "";
        updatePart(activePart, {
            questionHtml: html,
            sourceQuestionsText,
            questions: syncQuestions(html, currentPart.questions),
        });
        setBlockStatuses((previous) =>
            previous.map((status, index) =>
                index === activePart
                    ? sourceQuestionsText.trim() ? "Ready" : "Empty"
                    : status
            )
        );
        setBlockErrors((previous) =>
            previous.map((error, index) => index === activePart ? "" : error)
        );
    };

    const getPartSource = (index) => {
        const part = parts[index] || createEmptyPart();
        return {
            passageText: part.transcript || "",
            questionsText: index === activePart
                ? questionEditorRef.current?.innerText ??
                    questionEditorRef.current?.textContent ??
                    part.sourceQuestionsText ??
                    ""
                : part.sourceQuestionsText ?? part.questionHtml ?? "",
        };
    };

    const processPart = async (index) => {
        const source = getPartSource(index);
        if (!source.questionsText.trim()) {
            setBlockErrors((previous) =>
                previous.map((error, itemIndex) =>
                    itemIndex === index ? "Questions text is required." : error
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
        try {
            const { data } = await axios.post("/admin/tests/import-block", {
                testType: "listening",
                partIndex: index + 1,
                passageText: source.passageText,
                questionsText: source.questionsText,
                answersText: parts[index]?.answerSourceText || "",
            });
            setParts((previous) =>
                previous.map((part, itemIndex) => {
                    if (itemIndex !== index) return part;
                    const questions = syncQuestions(data.questionsHtml).map((question, questionIndex) => ({
                        ...question,
                        value: data.answers?.[questionIndex]?.value || "",
                    }));
                    return {
                        ...part,
                        transcript: data.passageText,
                        questionHtml: data.questionsHtml,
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
            setQuestionNumbersByPart((previous) =>
                previous.map((numbers, itemIndex) =>
                    itemIndex === index ? data.questionNumbers || [] : numbers
                )
            );
            setBlockStatuses((previous) =>
                previous.map((status, itemIndex) => itemIndex === index ? "Done" : status)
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
            return false;
        }
    };

    const importAllParts = async () => {
        const readyIndices = parts
            .map((_, index) => index)
            .filter((index) => getPartSource(index).questionsText.trim());
        let nextIndex = 0;
        await Promise.all(
            Array.from({ length: Math.min(3, readyIndices.length) }, async () => {
                while (nextIndex < readyIndices.length) {
                    const index = readyIndices[nextIndex];
                    nextIndex += 1;
                    await processPart(index);
                }
            })
        );
    };

    const handlePartTextExtract = (text, target) => {
        updatePart(
            activePart,
            target === "passage"
                ? { transcript: text }
                : {
                    questionHtml: text
                        .replace(/&/g, "&amp;")
                        .replace(/</g, "&lt;")
                        .replace(/>/g, "&gt;")
                        .replace(/\r\n?/g, "\n")
                        .split("\n")
                        .map((line) => `<p>${line}</p>`)
                        .join(""),
                    sourceQuestionsText: text,
                }
        );
        const source = getPartSource(activePart);
        const hasQuestions = target === "questions" ? Boolean(text.trim()) : Boolean(source.questionsText.trim());
        setBlockStatuses((previous) =>
            previous.map((status, index) =>
                index === activePart ? hasQuestions ? "Ready" : "Empty" : status
            )
        );
        setBlockErrors((previous) =>
            previous.map((error, index) => index === activePart ? "" : error)
        );
    };

    const handleTextImport = (parsed, answerKey) => {
        if (!questionEditorRef.current || !parsed.questions.length) {
            return;
        }

        const existingHtml = questionEditorRef.current.innerHTML;
        const oldQuestionCount = getQuestionDefs(existingHtml).length;
        const appendedHtml = buildQuestionHtml(parsed);
        const updatedHtml = `${existingHtml}${appendedHtml}`;
        const questions = syncQuestions(updatedHtml, currentPart.questions);

        parsed.questions.forEach((question, index) => {
            const answer = answerKey[question.number];
            if (answer && questions[oldQuestionCount + index]) {
                questions[oldQuestionCount + index].value = answer;
            }
        });

        questionEditorRef.current.innerHTML = updatedHtml;
        const sourceQuestionsText =
            questionEditorRef.current?.innerText ??
            questionEditorRef.current?.textContent ??
            "";
        updatePart(activePart, {
            questionHtml: updatedHtml,
            sourceQuestionsText,
            questions,
        });
        setBlockStatuses((previous) =>
            previous.map((status, index) =>
                index === activePart
                    ? currentPart.transcript || sourceQuestionsText.trim()
                        ? "Ready"
                        : "Empty"
                    : status
            )
        );
    };

    const handleFileImport = (json, passedWarnings = []) => {
        const importedParts = jsonToParts(json);
        if (!importedParts.length) {
            throw new Error("AI javobida Listening part topilmadi.");
        }

        const backendWarnings = [
            ...(Array.isArray(json?.warnings) ? json.warnings : []),
            ...(Array.isArray(passedWarnings) ? passedWarnings : []),
        ].filter(
            (warning) => typeof warning === "string" && warning.trim()
        );
        const warnings = [
            ...backendWarnings,
            ...(importedParts.warnings || []),
        ];
        if (importedParts.length !== parts.length) {
            warnings.push(
                importedParts.length > 4
                    ? `AI ${importedParts.length} ta Part qaytardi`
                    : `AI ${importedParts.length} ta Part topdi; qolgan partlar o'zgarishsiz qoldi.`
            );
        }

        const nextParts = Array.from(
            { length: Math.max(parts.length, importedParts.length) },
            (_, index) => parts[index] || createEmptyPart()
        );
        if (questionEditorRef.current && nextParts[activePart]) {
            const currentHtml = questionEditorRef.current.innerHTML;
            nextParts[activePart] = {
                ...nextParts[activePart],
                questionHtml: currentHtml,
                questions: syncQuestions(
                    currentHtml,
                    nextParts[activePart].questions
                ),
            };
        }

        for (let index = 0; index < importedParts.length; index += 1) {
            const importedPart = importedParts[index];
            const current = nextParts[index];
            nextParts[index] = {
                ...current,
                keepInTest: true,
                questionHtml: importedPart.questionHtml,
                questions: syncQuestions(
                    importedPart.questionHtml,
                    importedPart.questions
                ),
                ...(typeof importedPart.transcript === "string"
                    ? { transcript: importedPart.transcript }
                    : {}),
            };
        }

        warnings.push(...getListeningImportWarnings(nextParts));
        setAiImportWarnings(
            [...new Set(warnings)].filter(
                (warning) => typeof warning === "string" && warning.trim()
            )
        );
        setParts(nextParts);
        setActivePart(0);
        setShowAiReviewBanner(true);
        setShowPreview(true);
    };

    const handleFormatSelection = () => {
        const selection = window.getSelection();
        const editor = questionEditorRef.current;
        if (!selection || !editor || selection.rangeCount === 0) {
            formatRangeRef.current = null;
            setFormatToolbar(null);
            return;
        }

        const range = selection.getRangeAt(0);
        if (range.collapsed || !editor.contains(range.commonAncestorContainer)) {
            formatRangeRef.current = null;
            setFormatToolbar(null);
            return;
        }

        formatRangeRef.current = range.cloneRange();
        const rect = range.getBoundingClientRect();
        setFormatToolbar({
            top: Math.max(8, rect.top - 42),
            left: Math.max(8, rect.left),
        });
    };

    const applyTextFormat = (type) => {
        const range = formatRangeRef.current;
        if (!range || !questionEditorRef.current?.contains(range.commonAncestorContainer)) {
            setFormatToolbar(null);
            return;
        }

        if (type === "normal") {
            let node = range.commonAncestorContainer;
            if (node.nodeType === 3) node = node.parentNode;

            while (node && node !== questionEditorRef.current) {
                if (
                    node.classList &&
                    (node.classList.contains("highlight-bold") ||
                        node.classList.contains("highlight-large") ||
                        node.style?.color)
                ) {
                    const parent = node.parentNode;
                    while (node.firstChild) {
                        parent.insertBefore(node.firstChild, node);
                    }
                    parent.removeChild(node);
                    node = parent;
                    continue;
                }
                node = node.parentNode;
            }
        } else {
            const span = document.createElement("span");
            span.className =
                type === "bold" ? "highlight-bold" : "highlight-large";
            span.appendChild(range.extractContents());
            range.insertNode(span);
        }

        window.getSelection()?.removeAllRanges();
        formatRangeRef.current = null;
        setFormatToolbar(null);
        handleQuestionInput();
    };

    const applyTextColor = (color) => {
        const range = formatRangeRef.current;
        if (!range || !questionEditorRef.current?.contains(range.commonAncestorContainer)) {
            setFormatToolbar(null);
            return;
        }

        const span = document.createElement("span");
        span.style.color = color;
        span.appendChild(range.extractContents());
        range.insertNode(span);
        window.getSelection()?.removeAllRanges();
        formatRangeRef.current = null;
        setFormatToolbar(null);
        handleQuestionInput();
    };

    const insertHtml = (html) => {
        const editor = questionEditorRef.current;
        if (!editor) return;

        editor.focus();
        const selection = window.getSelection();
        if (!selection || selection.rangeCount === 0) {
            editor.insertAdjacentHTML("beforeend", html);
        } else {
            const range = selection.getRangeAt(0);
            if (!editor.contains(range.commonAncestorContainer)) {
                editor.insertAdjacentHTML("beforeend", html);
            } else {
                range.deleteContents();
                const fragment = range.createContextualFragment(html);
                range.insertNode(fragment);
                selection.removeAllRanges();
                const nextRange = document.createRange();
                nextRange.selectNodeContents(editor);
                nextRange.collapse(false);
                selection.addRange(nextRange);
            }
        }

        handleQuestionInput();
    };

    const handleInsertTable = () => {
        const rows = Math.max(1, Number(tableConfig.rows) || 1);
        const cols = Math.max(1, Number(tableConfig.cols) || 1);
        const width = Math.min(100, Math.max(20, Number(tableConfig.width) || 100));
        const height = Math.max(0, Number(tableConfig.height) || 0);
        const rowHeights = parseDimensionList(tableConfig.rowHeights, "px");
        const colWidths = parseDimensionList(tableConfig.colWidths, "%");

        const headerHeight =
            rowHeights.length === rows + 1 ? rowHeights[0] : null;
        const bodyRowHeights =
            rowHeights.length === rows + 1 ? rowHeights.slice(1) : rowHeights;

        const headerCells = Array.from({ length: cols }, (_, index) => {
            return `<th>Header ${index + 1}</th>`;
        }).join("");

        const bodyRows = Array.from({ length: rows }, (_, rowIndex) => {
            const cells = Array.from({ length: cols }, () => "<td>Cell</td>").join("");
            const rowHeight = bodyRowHeights[rowIndex];
            const rowStyle = rowHeight ? ` style="height:${rowHeight};"` : "";
            return `<tr${rowStyle}>${cells}</tr>`;
        }).join("");

        const heightStyle = height > 0 ? `height:${height}px;` : "";
        const headerStyle = headerHeight ? ` style="height:${headerHeight};"` : "";
        const colGroupHtml = colWidths.length
            ? `<colgroup>${Array.from({ length: cols }, (_, index) => {
                  const widthValue = colWidths[index];
                  return widthValue ? `<col style="width:${widthValue};" />` : "<col />";
              }).join("")}</colgroup>`
            : "";
        const tableLayout = colWidths.length ? "table-layout:fixed;" : "";
        const tableHtml = `
<div class="listening-table-wrap" style="width:${width}%;${heightStyle}">
    <table class="listening-inline-table" style="width:100%;${heightStyle}${tableLayout}">
        ${colGroupHtml}
        <thead>
            <tr${headerStyle}>${headerCells}</tr>
        </thead>
        <tbody>
            ${bodyRows}
        </tbody>
    </table>
</div>
`;

        insertHtml(tableHtml);
    };

    const handleAnswersChange = (nextAnswers) => {
        updatePart(activePart, {
            questions: currentPart.questions.map((q, i) => ({
                ...q,
                value: nextAnswers[i] || "",
            })),
        });
        setNeedsAnswerNumbers((previous) =>
            previous.map((numbers, index) =>
                index === activePart
                    ? numbers.filter((number) => {
                        const questionIndex = questionNumbersByPart[index].indexOf(number);
                        return questionIndex < 0 || !String(nextAnswers[questionIndex] || "").trim();
                    })
                    : numbers
            )
        );
    };

    const handlePartImageChange = (index, e) => {
        const file = e.target.files[0] || null;
        setParts((prev) => {
            const next = [...prev];
            const current = next[index] || createEmptyPart();
            if (current.imagePreview) {
                URL.revokeObjectURL(current.imagePreview);
            }
            next[index] = {
                ...current,
                imageFile: file,
                imagePreview: file ? URL.createObjectURL(file) : null,
            };
            return next;
        });
    };

    const handlePartAudioChange = (index, e) => {
        const file = e.target.files[0] || null;
        setParts((prev) => {
            const next = [...prev];
            const current = next[index] || createEmptyPart();
            next[index] = {
                ...current,
                audioFile: file,
            };
            return next;
        });
    };

    const handleSharedAudioChange = (e) => {
        const file = e.target.files[0] || null;
        setSharedAudioFile(file);
    };

    const handleClear = () => {
        parts.forEach((part) => {
            if (part.imagePreview) {
                URL.revokeObjectURL(part.imagePreview);
            }
        });
        setTitle("");
        setAudience("regular");
        setAudioMode("perPart");
        setSharedAudioFile(null);
        setActivePart(0);
        setParts(Array.from({ length: 4 }, () => createEmptyPart()));
        setShowPreview(false);
        setShowAiReviewBanner(false);
        setAiImportWarnings([]);
        setCopiedKey(null);
        setBlockStatuses(["Empty", "Empty", "Empty", "Empty"]);
        setBlockErrors(["", "", "", ""]);
        setNeedsAnswerNumbers([[], [], [], []]);
        setQuestionNumbersByPart([[], [], [], []]);
        if (questionEditorRef.current) questionEditorRef.current.innerHTML = "";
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

    const handleSubmitFull = async () => {
        if (!title) {
            alert("Iltimos, test nomini kiriting!");
            return;
        }

        const allUpdatedParts = parts.map((part, index) => {
            const questionHtml =
                index === activePart
                    ? questionEditorRef.current?.innerHTML || part.questionHtml
                    : part.questionHtml;
            const syncedQuestions = syncQuestions(questionHtml, part.questions);
            return {
                ...part,
                questionHtml,
                questions: syncedQuestions,
            };
        });

        const selectedParts = allUpdatedParts.filter(
            (part) => part.keepInTest !== false
        );
        if (allUpdatedParts.length > 4 && selectedParts.length !== 4) {
            alert(
                `AI ${allUpdatedParts.length} ta Part qaytardi. Testni saqlash uchun aynan 4 tasini tanlang.`
            );
            return;
        }
        const updatedParts = selectedParts;
        const validationWarnings = getListeningImportWarnings(updatedParts);
        if (
            validationWarnings.length > 0 &&
            !window.confirm(
                `Testni tekshiring:\n${validationWarnings
                    .map((warning) => `• ${warning}`)
                    .join("\n")}\n\nBaribir saqlansinmi?`
            )
        ) {
            return;
        }

        const emptyIndex = updatedParts.findIndex(
            (part) => !part.questionHtml?.trim()
        );
        if (emptyIndex !== -1) {
            alert(`Part ${emptyIndex + 1} savollar matnini kiriting!`);
            return;
        }

        if (audioMode === "shared") {
            if (!sharedAudioFile) {
                alert("Barcha partlar uchun bitta audio fayl tanlang!");
                return;
            }
        } else {
            const missingAudioIndex = updatedParts.findIndex(
                (part) => !part.audioFile
            );
            if (missingAudioIndex !== -1) {
                alert(`Part ${missingAudioIndex + 1} uchun audio fayl tanlang!`);
                return;
            }
        }

        const unansweredCount = updatedParts.reduce(
            (total, part) =>
                total +
                part.questions.filter(
                    (question) =>
                        question.value == null ||
                        String(question.value).trim() === ""
                ).length,
            0
        );
        if (
            unansweredCount > 0 &&
            !window.confirm(
                `${unansweredCount} ta savolning javobi bo'sh. Baribir saqlansinmi?`
            )
        ) {
            return;
        }

        setParts(allUpdatedParts);

        const payloadParts = updatedParts.map((part) => ({
            transcript: part.transcript || "",
            testText: part.questionHtml,
            questions: part.questions,
        }));

        const formData = new FormData();
        formData.append("title", title);
        formData.append("audience", audience);
        formData.append("audioMode", audioMode);
        formData.append("parts", JSON.stringify(payloadParts));
        if (audioMode === "shared" && sharedAudioFile) {
            formData.append("audio", sharedAudioFile);
        }
        updatedParts.forEach((part, index) => {
            if (part.imageFile) {
                formData.append(`imagePart${index}`, part.imageFile);
            }
            if (audioMode === "perPart" && part.audioFile) {
                formData.append(`audioPart${index}`, part.audioFile);
            }
        });

        try {
            setSaving(true);
            await axios.post("/testl/full", formData, {
                headers: { "Content-Type": "multipart/form-data" },
            });
            alert("✅ Listening test saqlandi!");
            handleClear();
        } catch (err) {
            alert("❌ Xatolik: " + (err.response?.data?.message || err.message));
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="listening-container">
            <h2>🎧 IELTS Listening Test Upload</h2>

            <div className="listening-form">
                <div className="listening-field">
                    <label>Test nomi</label>
                    <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="Listening test nomi"
                    />
                </div>

                <div className="listening-field">
                    <label>Test turi</label>
                    <select
                        value={audience}
                        onChange={(e) => setAudience(e.target.value)}
                    >
                        <option value="regular">Oddiy test</option>
                        <option value="mooc">Mooc test uchun</option>
                    </select>
                </div>

                <div className="listening-field">
                    <label>Audio yuklash turi</label>
                    <div className="audio-mode-selector">
                        <label
                            className={`audio-mode-option ${
                                audioMode === "shared" ? "active" : ""
                            }`}
                        >
                            <input
                                type="radio"
                                name="audio-mode"
                                value="shared"
                                checked={audioMode === "shared"}
                                onChange={(e) => setAudioMode(e.target.value)}
                            />
                            <div>
                                <strong>Full audio</strong>
                                <span>Bitta fayl 4 ta part uchun umumiy ishlatiladi.</span>
                            </div>
                        </label>

                        <label
                            className={`audio-mode-option ${
                                audioMode === "perPart" ? "active" : ""
                            }`}
                        >
                            <input
                                type="radio"
                                name="audio-mode"
                                value="perPart"
                                checked={audioMode === "perPart"}
                                onChange={(e) => setAudioMode(e.target.value)}
                            />
                            <div>
                                <strong>Audio per part</strong>
                                <span>Har bir part uchun alohida fayl yuklanadi.</span>
                            </div>
                        </label>
                    </div>
                </div>

                {audioMode === "shared" && (
                    <div className="listening-field">
                        <label>Barcha partlar uchun audio (majburiy)</label>
                        <input
                            type="file"
                            accept="audio/*"
                            onChange={handleSharedAudioChange}
                        />
                        {sharedAudioFile && (
                            <p className="file-note">{sharedAudioFile.name}</p>
                        )}
                    </div>
                )}

                <div className="part-tabs">
                    {parts.map((part, i) => (
                        <div className="part-tab" key={`part-${i}`}>
                            <button
                                type="button"
                                className={activePart === i ? "active" : ""}
                                onClick={() => {
                                    saveCurrentPart();
                                    setActivePart(i);
                                }}
                            >
                                Part {i + 1}
                            </button>
                            <span
                                className={`block-import-status block-import-status--${blockStatuses[i].toLowerCase()}`}
                                title={blockErrors[i] || undefined}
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
                                        processPart(i);
                                    }}
                                    disabled={blockStatuses.includes("Processing")}
                                >
                                    Retry
                                </button>
                            )}
                            {parts.length > 4 && (
                                <label>
                                    <input
                                        type="checkbox"
                                        checked={part.keepInTest !== false}
                                        onChange={(event) =>
                                            setParts((previous) =>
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
                                        aria-label={`Include Part ${i + 1} in test`}
                                    />
                                    Keep
                                </label>
                            )}
                        </div>
                    ))}
                </div>

                <ImportTools
                    module="listening"
                    onTextImport={handleTextImport}
                    onFileImport={handleFileImport}
                    onTextExtract={handlePartTextExtract}
                    answersText={currentPart.answerSourceText || ""}
                    onAnswersTextChange={(answerSourceText) =>
                        updatePart(activePart, { answerSourceText })
                    }
                    onAiImport={() => processPart(activePart)}
                    onImportAll={importAllParts}
                    importAllDisabled={parts.some(
                        (_, index) => !getPartSource(index).questionsText.trim()
                    )}
                    aiImportDisabled={
                        !getPartSource(activePart).questionsText.trim() ||
                        blockStatuses.includes("Processing")
                    }
                    isAiImporting={blockStatuses.includes("Processing")}
                />
                {blockErrors[activePart] ? (
                    <p className="ai-import-error" role="alert">
                        {blockErrors[activePart]}
                    </p>
                ) : null}
                <div className="listening-field">
                    <label htmlFor={`part-transcript-${activePart}`}>
                        Part {activePart + 1} transcript (ixtiyoriy)
                    </label>
                    <textarea
                        id={`part-transcript-${activePart}`}
                        value={currentPart.transcript || ""}
                        onChange={(event) => updatePart(activePart, { transcript: event.target.value })}
                        placeholder="Transcript (optional)"
                        rows={5}
                    />
                </div>
                <div className="part-image-row">
                    {audioMode === "perPart" && (
                        <div className="listening-field">
                            <label>Part {activePart + 1} audio (majburiy)</label>
                            <input
                                type="file"
                                accept="audio/*"
                                onChange={(e) => handlePartAudioChange(activePart, e)}
                            />
                            {currentPart.audioFile && (
                                <p className="file-note">{currentPart.audioFile.name}</p>
                            )}
                        </div>
                    )}
                    <div className="listening-field">
                        <label>Part {activePart + 1} rasm (ixtiyoriy)</label>
                        <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => handlePartImageChange(activePart, e)}
                        />
                        {currentPart.imageFile && (
                            <p className="file-note">{currentPart.imageFile.name}</p>
                        )}
                    </div>
                </div>

                {currentPart.imagePreview && (
                    <div className="image-preview">
                        <img src={currentPart.imagePreview} alt="preview" />
                    </div>
                )}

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

                <div className="listening-editor-toolbar">
                    <span className="toolbar-label">Table:</span>
                    <button type="button" onClick={handleInsertTable}>
                        Insert Table
                    </button>
                    <div className="toolbar-field">
                        <label htmlFor="listening-table-rows">Rows</label>
                        <input
                            id="listening-table-rows"
                            type="number"
                            min="1"
                            max="20"
                            value={tableConfig.rows}
                            onChange={(e) =>
                                setTableConfig((prev) => ({
                                    ...prev,
                                    rows: e.target.value,
                                }))
                            }
                        />
                    </div>
                    <div className="toolbar-field">
                        <label htmlFor="listening-table-cols">Cols</label>
                        <input
                            id="listening-table-cols"
                            type="number"
                            min="1"
                            max="12"
                            value={tableConfig.cols}
                            onChange={(e) =>
                                setTableConfig((prev) => ({
                                    ...prev,
                                    cols: e.target.value,
                                }))
                            }
                        />
                    </div>
                    <div className="toolbar-field">
                        <label htmlFor="listening-table-width">Width %</label>
                        <input
                            id="listening-table-width"
                            type="number"
                            min="20"
                            max="100"
                            value={tableConfig.width}
                            onChange={(e) =>
                                setTableConfig((prev) => ({
                                    ...prev,
                                    width: e.target.value,
                                }))
                            }
                        />
                    </div>
                    <div className="toolbar-field">
                        <label htmlFor="listening-table-height">Height px</label>
                        <input
                            id="listening-table-height"
                            type="number"
                            min="0"
                            max="800"
                            value={tableConfig.height}
                            onChange={(e) =>
                                setTableConfig((prev) => ({
                                    ...prev,
                                    height: e.target.value,
                                }))
                            }
                        />
                    </div>
                    <div className="toolbar-field toolbar-field--wide">
                        <label htmlFor="listening-table-row-heights">Row heights</label>
                        <input
                            id="listening-table-row-heights"
                            type="text"
                            placeholder="e.g. 36, 44, 52 (px)"
                            title="Comma-separated row heights. If you give rows+1 values, the first one is used for the header row."
                            value={tableConfig.rowHeights}
                            onChange={(e) =>
                                setTableConfig((prev) => ({
                                    ...prev,
                                    rowHeights: e.target.value,
                                }))
                            }
                        />
                    </div>
                    <div className="toolbar-field toolbar-field--wide">
                        <label htmlFor="listening-table-col-widths">Col widths</label>
                        <input
                            id="listening-table-col-widths"
                            type="text"
                            placeholder="e.g. 30, 70 or 120px, 200px"
                            title="Comma-separated column widths. Numbers default to %, or use px explicitly."
                            value={tableConfig.colWidths}
                            onChange={(e) =>
                                setTableConfig((prev) => ({
                                    ...prev,
                                    colWidths: e.target.value,
                                }))
                            }
                        />
                    </div>
                    <span className="toolbar-note">
                        Editor: Questions
                    </span>
                </div>

                <div className="listening-editors">
                    <div className="editor-col">
                        <h3>Questions (Part {activePart + 1})</h3>
                        <div
                            className="editor-box"
                            ref={questionEditorRef}
                            contentEditable
                            onInput={handleQuestionInput}
                            onMouseUp={handleFormatSelection}
                            onKeyUp={handleFormatSelection}
                            data-placeholder="Savollar matnini yozing va tokenlardan foydalaning..."
                        />
                    </div>
                </div>

                {formatToolbar && (
                    <div
                        className="listening-format-toolbar"
                        style={formatToolbar}
                    >
                        <button
                            type="button"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => applyTextFormat("normal")}
                        >
                            Normal
                        </button>
                        <button
                            type="button"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => applyTextFormat("bold")}
                        >
                            Bold
                        </button>
                        <button
                            type="button"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => applyTextFormat("large")}
                        >
                            Large
                        </button>
                        <label className="listening-text-color">
                            Color
                            <input
                                type="color"
                                aria-label="Text color"
                                value={textColor}
                                onChange={(event) => {
                                    setTextColor(event.target.value);
                                    applyTextColor(event.target.value);
                                }}
                            />
                        </label>
                    </div>
                )}

                <div className="preview-toggle">
                    <button
                        type="button"
                        onClick={() => {
                            saveCurrentPart();
                            setShowPreview((prev) => !prev);
                        }}
                    >
                        {showPreview ? "Hide Preview" : "Preview (1:1)"}
                    </button>
                </div>

                {showPreview && (
                    <>
                        {showAiReviewBanner && (
                            <div className="ai-review-banner" role="status">
                                <p>
                                    AI natijasini tekshiring. Audio fayllarni qo'lda yuklang, keyin Save bosing.
                                </p>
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
                            html={currentPart.questionHtml}
                            answers={currentPart.questions.map((q) => q.value)}
                            onAnswersChange={handleAnswersChange}
                        />
                        <AnswerKey
                            questions={currentPart.questions}
                            onAnswersChange={handleAnswersChange}
                        />
                    </>
                )}

                <div className="actions">
                    <button type="button" onClick={handleSubmitFull} disabled={saving}>
                        {saving ? "Saving..." : "💾 Saqlash"}
                    </button>
                    <button type="button" className="ghost" onClick={handleClear}>
                        🗑 Tozalash
                    </button>
                </div>
            </div>
        </div>
    );
}

export default ListeningTest;
