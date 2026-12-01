import { buildQuestionHtml } from "./mcq";

const escapeHtml = (value) =>
    String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");

const sanitizeTokenText = (value) =>
    String(value ?? "")
        .replace(/\|/g, "/")
        .replace(/\[/g, "(")
        .replace(/\]/g, ")");

const getOptionTexts = (options) => {
    if (typeof options === "string") {
        return options.split("|").map((option) => option.trim());
    }

    if (Array.isArray(options)) {
        return options.map((option) =>
            option && typeof option === "object"
                ? option.text ?? option.value ?? option.option ?? ""
                : option
        );
    }

    if (options && typeof options === "object") {
        return Object.values(options).map((option) =>
            option && typeof option === "object"
                ? option.text ?? option.value ?? option.option ?? ""
                : option
        );
    }

    return [];
};

const getGroupType = (group) =>
    String(group.kind || group.type || "")
        .toLowerCase()
        .replace(/[^a-z]/g, "");

const normalizeGroupType = (type) =>
    ({
        matchinginformation: "matching-information",
        matchingheadings: "matching-headings",
        matchingfeatures: "matching-features",
        matchingsentenceendings: "matching-sentence-endings",
        summarywithlist: "summary-with-list",
        diagramlabel: "diagram-label",
        flowchart: "flow-chart",
        flowchartcompletion: "flow-chart",
        notecompletion: "note",
        tablecompletion: "table",
        sentencecompletion: "sentence",
        summarycompletion: "summary",
    })[type] || type;

const SUPPORTED_GROUP_TYPES = new Set([
    "mcq",
    "tfng",
    "ynng",
    "checkbox",
    "matching",
    "matching-information",
    "matching-headings",
    "matching-features",
    "matching-sentence-endings",
    "summary-with-list",
    "short",
    "note",
    "table",
    "flow",
    "flow-chart",
    "sentence",
    "summary",
    "summary-completion",
    "diagram-label",
]);

const getAnswerValue = (answer) =>
    answer === null || answer === undefined ? "" : String(answer).trim();

const normalizeChoiceAnswer = (answer, type) => {
    const value = getAnswerValue(answer);
    if (!value) return "";
    const normalized = value.toUpperCase().replace(/\s+/g, " ");
    const aliases =
        type === "tfng"
            ? {
                TRUE: "True",
                T: "True",
                "T/F": "True",
                FALSE: "False",
                F: "False",
                "NOT GIVEN": "Not Given",
                NG: "Not Given",
                "N/G": "Not Given",
            }
            : {
                YES: "Yes",
                Y: "Yes",
                NO: "No",
                N: "No",
                "NOT GIVEN": "Not Given",
                NG: "Not Given",
                "N/G": "Not Given",
            };
    return aliases[normalized] || value;
};

const MULTI_TOKEN_TYPES = new Set([
    "checkbox",
    "multi",
    "multi2",
    "choose2",
    "twoselect",
]);

const getWeightedQuestionCount = (testText) => {
    let total = 0;
    const tokenPattern = /\[\[([^\]]+)\]\]/g;
    let match;
    while ((match = tokenPattern.exec(String(testText || "")))) {
        const [rawType, rawOptions = ""] = match[1].split(/:(.*)/s);
        const type = String(rawType || "")
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "");
        if (!MULTI_TOKEN_TYPES.has(type)) {
            total += 1;
            continue;
        }
        const [rawMax] = rawOptions.trim().split(/:(.+)/s);
        const max = Number.parseInt(rawMax, 10);
        total += Number.isFinite(max) && max > 0 ? max : 2;
    }
    return total;
};

const setWarnings = (items, warnings) => {
    Object.defineProperty(items, "warnings", {
        configurable: true,
        enumerable: false,
        value: [...new Set(warnings)],
    });
    return items;
};

const getMatchingToken = (type, group, groupId) => {
    const labels = getOptionTexts(group.options);
    if (type === "matching") {
        return `[[matching-headings:${labels
            .map(sanitizeTokenText)
            .map(escapeHtml)
            .join("|")}]]`;
    }
    const reusable =
        typeof group.reusable === "boolean"
            ? group.reusable
            : type === "matching-information" || type === "matching-features";
    const metadata = `${reusable ? "reusable" : "once"}:group=${groupId}`;
    return `[[${type}:${labels
        .map(sanitizeTokenText)
        .map(escapeHtml)
        .join("|")}:${metadata}]]`;
};

const getCompletionToken = (type, group) => {
    const instruction = String(group.instruction || "");
    const inferredLimit = instruction.match(
        /(?:NO MORE THAN|UP TO|A MAXIMUM OF)\s+(ONE|TWO|THREE|FOUR|FIVE|SIX|SEVEN|EIGHT|NINE|TEN|\d+)\s+WORDS?\b/i
    );
    const rawLimit =
        group.wordLimit ||
        (/\bone\s+word\s+and\/or\s+(?:a\s+)?number\b/i.test(instruction)
            ? 1
            : inferredLimit?.[1]);
    const wordLimit =
        Number(rawLimit) ||
        {
            ONE: 1,
            TWO: 2,
            THREE: 3,
            FOUR: 4,
            FIVE: 5,
            SIX: 6,
            SEVEN: 7,
            EIGHT: 8,
            NINE: 9,
            TEN: 10,
        }[String(rawLimit || "").toUpperCase()];
    const andNumber =
        group.wordLimitAndNumber === true ||
        /\bone\s+word\s+and\/or\s+(?:a\s+)?number\b/i.test(instruction);
    const suffix =
        Number.isFinite(wordLimit) && wordLimit > 0
            ? `:words=${wordLimit}${andNumber ? ":and-number" : ""}`
            : "";
    if (type === "diagram-label") {
        const options = getOptionTexts(group.options);
        if (options.length) {
            return `[[diagram-label:${options
                .map(sanitizeTokenText)
                .map(escapeHtml)
                .join("|")}]]`;
        }
    }
    const tokenTypes = {
        short: "input",
        note: "note",
        table: "table",
        flow: "flow-chart",
        "flow-chart": "flow-chart",
        sentence: "sentence",
        summary: "summary",
        "summary-completion": "summary",
    };
    return `[[${tokenTypes[type] || "input"}${suffix}]]`;
};

const buildItemHtml = (type, group, item, groupId, warnings) => {
    if (type === "mcq") {
        const options = getOptionTexts(item.options ?? group.options).map(
            (text, index) => ({
                letter: String.fromCharCode(65 + index),
                text: sanitizeTokenText(text),
            })
        );
        return buildQuestionHtml({
            intro: "",
            questions: [{ number: item.number, stem: item.stem, options }],
        });
    }

    let token;
    if (type === "tfng") {
        token = "[[tfng]]";
    } else if (type === "ynng") {
        token = "[[ynng]]";
    } else if (
        [
            "matching",
            "matching-information",
            "matching-headings",
            "matching-features",
            "matching-sentence-endings",
        ].includes(type)
    ) {
        token = getMatchingToken(type, group, groupId);
    } else if (type === "summary-with-list") {
        const options = getOptionTexts(group.options)
            .map(sanitizeTokenText)
            .map(escapeHtml)
            .join("|");
        token = `[[summary-with-list:${options}]]`;
    } else if (type === "checkbox") {
        const options = getOptionTexts(group.options)
            .map(sanitizeTokenText)
            .map(escapeHtml)
            .join("|");
        token = `[[checkbox:${escapeHtml(group.max ?? 2)}:${options}]]`;
    } else if (
        [
            "short",
            "note",
            "table",
            "flow",
            "flow-chart",
            "sentence",
            "summary",
            "summary-completion",
            "diagram-label",
        ].includes(type)
    ) {
        token = getCompletionToken(type, group);
    } else {
        warnings.push(
            `Unsupported imported question type "${type || "unknown"}"; inserted as a text answer.`
        );
        token = "[[input]]";
    }

    return `<p><strong>${escapeHtml(item.number)}</strong> ${escapeHtml(
        item.stem
    )}</p><p>${token}</p>`;
};

const toPassageList = (json) => {
    if (Array.isArray(json)) return json;
    if (Array.isArray(json?.passages)) return json.passages;
    if (json?.passage && typeof json.passage === "object") {
        return [json.passage];
    }
    if (json && (json.readingHtml !== undefined || json.groups)) return [json];
    if (json?.data && typeof json.data === "object") return toPassageList(json.data);
    return [];
};

const toPartList = (json) => {
    if (Array.isArray(json)) return json;
    if (Array.isArray(json?.parts)) return json.parts;
    if (json?.data && typeof json.data === "object") return toPartList(json.data);
    return [];
};

const getQuestionValue = (type, group, item) => {
    const answer = getAnswerValue(item.answer);
    if (type.startsWith("matching")) {
        const labels = getOptionTexts(group.options).map(sanitizeTokenText);
        return labels.includes(sanitizeTokenText(answer))
            ? sanitizeTokenText(answer)
            : "";
    }
    if (type === "tfng" || type === "ynng") {
        return normalizeChoiceAnswer(answer, type);
    }
    if (type === "mcq") return answer.toUpperCase();
    if (type === "checkbox") {
        return answer
            .replace(/\band\b/gi, ",")
            .split(/[,/&+]/)
            .map((option) => option.trim().toUpperCase())
            .filter(Boolean)
            .join(", ");
    }
    return answer;
};

const IMPORTED_KINDS = new Set([
    "mcq",
    "mcq_multi",
    "tfng",
    "ynng",
    "matching_information",
    "matching_headings",
    "matching_features",
    "matching_sentence_endings",
    "sentence_completion",
    "summary_completion",
    "summary_completion_list",
    "note_completion",
    "table_completion",
    "flowchart_completion",
    "form_completion",
    "diagram_label",
    "plan_map_labelling",
    "short_answer",
]);

const MATCHING_KINDS = new Set([
    "matching_information",
    "matching_headings",
    "matching_features",
    "matching_sentence_endings",
    "summary_completion_list",
]);

const LAYOUT_KINDS = new Set([
    "sentence_completion",
    "summary_completion",
    "note_completion",
    "table_completion",
    "flowchart_completion",
    "form_completion",
]);

const SAFE_LAYOUT_TAGS = new Set([
    "p",
    "ul",
    "li",
    "table",
    "thead",
    "tbody",
    "tr",
    "td",
    "th",
    "strong",
    "em",
    "br",
]);

const DROP_LAYOUT_TAGS = new Set([
    "script",
    "style",
    "iframe",
    "object",
    "embed",
    "svg",
    "math",
]);

const getOptionLabels = (options) => {
    if (!Array.isArray(options)) return [];
    return options.map((option) =>
        option && typeof option === "object"
            ? option.label ?? ""
            : option
    );
};

const sanitizeLayoutHtml = (html) => {
    if (typeof DOMParser === "undefined") return escapeHtml(html);
    const parsed = new DOMParser().parseFromString(
        `<body>${String(html || "")}</body>`,
        "text/html"
    );
    const renderNode = (node) => {
        if (node.nodeType === 3) return escapeHtml(node.nodeValue);
        if (node.nodeType !== 1) return "";
        const tag = node.tagName.toLowerCase();
        if (DROP_LAYOUT_TAGS.has(tag)) return "";
        const content = [...node.childNodes].map(renderNode).join("");
        if (!SAFE_LAYOUT_TAGS.has(tag)) return content;
        if (tag === "br") return "<br>";
        return `<${tag}>${content}</${tag}>`;
    };
    return [...parsed.body.childNodes].map(renderNode).join("");
};

const normalizeNewKind = (group) => {
    const rawKind = String(group?.kind ?? group?.type ?? "")
        .trim()
        .toLowerCase()
        .replace(/[\s-]+/g, "_");
    const legacyKinds = {
        checkbox: "mcq_multi",
        matching: "matching_headings",
        summary_with_list: "summary_completion_list",
        note: "note_completion",
        table: "table_completion",
        flow_chart: "flowchart_completion",
        flow: "flowchart_completion",
        sentence: "sentence_completion",
        summary: "summary_completion",
        short: "short_answer",
    };
    return legacyKinds[rawKind] || rawKind;
};

const isNewGroupShape = (group) =>
    Boolean(group && typeof group === "object" && group.kind);

const getNewGroupRange = (group, items) => {
    const numbers = items
        .map((item) => Number(item.number))
        .filter(Number.isFinite);
    return {
        from: group.range?.from ?? numbers[0] ?? "",
        to: group.range?.to ?? numbers[numbers.length - 1] ?? numbers[0] ?? "",
    };
};

const getNewQuestionValue = (kind, group, item, warnings, location) => {
    const answer = getAnswerValue(item.answer);
    if (!answer) {
        warnings.push(`${location}, savol ${item.number}: javob ko'rsatilmagan.`);
        return "";
    }

    if (
        MATCHING_KINDS.has(kind) ||
        (["diagram_label", "plan_map_labelling"].includes(kind) &&
            getOptionLabels(group.options).length)
    ) {
        const labels = getOptionLabels(group.options);
        const matchingLabel = labels.find(
            (label) =>
                String(label).trim().toLowerCase() === answer.toLowerCase()
        );
        return matchingLabel ?? "";
    }
    if (kind === "tfng" || kind === "ynng") {
        return normalizeChoiceAnswer(answer, kind);
    }
    if (kind === "mcq") return answer.toUpperCase();
    if (kind === "mcq_multi") {
        return answer
            .replace(/\band\b/gi, ",")
            .split(/[,/&+]/)
            .map((option) => option.trim().toUpperCase())
            .filter(Boolean)
            .join(", ");
    }
    return answer;
};

const buildNewItemHtml = (kind, group, item, groupId, warnings, location) => {
    const number = escapeHtml(item.number);
    const stem = escapeHtml(item.stem);
    if (kind === "mcq") {
        const options = getOptionTexts(item.options ?? group.options).map(
            (text, index) => ({
                letter: String.fromCharCode(65 + index),
                text: sanitizeTokenText(text),
            })
        );
        return buildQuestionHtml({
            intro: "",
            questions: [{ number: item.number, stem: item.stem, options }],
        });
    }
    if (kind === "mcq_multi") {
        const labels = getOptionLabels(group.options)
            .map(sanitizeTokenText)
            .map(escapeHtml)
            .join("|");
        if (!labels) warnings.push(`${location}: mcq_multi options are missing.`);
        const max = Number(group.max) > 0 ? Number(group.max) : 2;
        return `<p><strong>${number}</strong> ${stem}</p><p>[[checkbox:${escapeHtml(
            max
        )}:${labels}]]</p>`;
    }
    if (kind === "tfng" || kind === "ynng") {
        return `<p><strong>${number}</strong> ${stem}</p><p>[[${kind}]]</p>`;
    }
    if (
        ["diagram_label", "plan_map_labelling"].includes(kind)
    ) {
        const labels = getOptionLabels(group.options)
            .map(sanitizeTokenText)
            .map(escapeHtml)
            .join("|");
        if (labels) {
            return `<p><strong>${number}</strong> ${stem}</p><p>[[diagram-label:${labels}]]</p>`;
        }
        if (["diagram_label", "plan_map_labelling"].includes(kind)) {
            warnings.push("Rasm/diagram qo'lda qo'shilsin");
        } else {
            warnings.push(`${location}: matching option labels are missing.`);
        }
    }
    if (MATCHING_KINDS.has(kind)) {
        const labels = getOptionLabels(group.options)
            .map(sanitizeTokenText)
            .map(escapeHtml)
            .join("|");
        if (!labels) {
            warnings.push(`${location}: matching option labels are missing.`);
        } else {
            const reusable = group.reusable === true ? "reusable" : "once";
            const tokenKind =
                kind === "matching_information"
                    ? "matching-information"
                    : kind === "matching_features"
                        ? "matching-features"
                        : kind === "matching_sentence_endings"
                            ? "matching-sentence-endings"
                            : kind === "summary_completion_list"
                                ? "summary-with-list"
                                : "matching-headings";
            return `<p><strong>${number}</strong> ${stem}</p><p>[[${tokenKind}:${labels}:${reusable}:group=${groupId}]]</p>`;
        }
    }
    if (kind === "sentence_completion" || kind === "summary_completion" ||
        kind === "note_completion" || kind === "table_completion" ||
        kind === "flowchart_completion" || kind === "form_completion") {
        const wordLimit = Number(group.wordLimit) > 0
            ? `:words=${Number(group.wordLimit)}`
            : "";
        const tokenKind =
            kind === "sentence_completion"
                ? "sentence"
                : kind === "summary_completion"
                    ? "summary"
                    : kind === "note_completion"
                        ? "note"
                        : kind === "table_completion"
                            ? "table"
                            : kind === "flowchart_completion"
                                ? "flow-chart"
                                : "input";
        return `<p><strong>${number}</strong> ${stem} [[${tokenKind}${wordLimit}]]</p>`;
    }
    return `<p><strong>${number}</strong> ${stem} [[input]]</p>`;
};

const appendNewGroup = ({
    group,
    blocks,
    questions,
    warnings,
    groupId,
    location,
}) => {
    const items = Array.isArray(group.items) ? group.items : [];
    let kind = normalizeNewKind(group);
    if (!IMPORTED_KINDS.has(kind)) {
        warnings.push(
            `Unsupported imported question type "${kind || "unknown"}"; using short_answer fallback.`
        );
        kind = "short_answer";
    }
    const range = getNewGroupRange(group, items);
    blocks.push(
        `<p><strong>Questions ${escapeHtml(range.from)}–${escapeHtml(range.to)}</strong></p>`
    );
    blocks.push(`<p>${escapeHtml(group.instruction || "")}</p>`);

    const hasSharedList =
        MATCHING_KINDS.has(kind) ||
        kind === "mcq_multi" ||
        ["diagram_label", "plan_map_labelling"].includes(kind);
    if (hasSharedList && Array.isArray(group.options)) {
        group.options.forEach((option) => {
            const label =
                option && typeof option === "object"
                    ? option.label ?? ""
                    : option;
            const text =
                option && typeof option === "object"
                    ? option.text ?? ""
                    : "";
            blocks.push(
                `<p><strong>${escapeHtml(label)}</strong> ${escapeHtml(text)}</p>`
            );
        });
        if (typeof group.reusable === "boolean") {
            blocks.push(
                group.reusable
                    ? "<p><em>You may use any option more than once.</em></p>"
                    : "<p><em>Each option may be used only once.</em></p>"
            );
        }
    }
    if (group.example && typeof group.example === "object") {
        blocks.push(
            `<p><em>Example: ${escapeHtml(group.example.text)} — ${escapeHtml(
                group.example.answer
            )}</em></p>`
        );
    }
    if (!items.length) {
        warnings.push(`${location}: question block contains no items.`);
        return;
    }

    const valueFor = (item) =>
        getNewQuestionValue(kind, group, item, warnings, location);
    if (LAYOUT_KINDS.has(kind) && group.layout) {
        const itemsByNumber = new Map(
            items.map((item) => [String(item.number), item])
        );
        const usedNumbers = new Set();
        const safeLayout = sanitizeLayoutHtml(group.layout).replace(
            /(?:(?:\.{3,}|…+|_{3,})\s*)?\[\[(\d+)\]\](?:\s*(?:\.{3,}|…+|_{3,}))?/g,
            (_, rawNumber) => {
                const item = itemsByNumber.get(rawNumber);
                if (!item) {
                    warnings.push(
                        `${location}: layout gap ${rawNumber} has no matching item.`
                    );
                    questions.push({ value: "" });
                } else {
                    usedNumbers.add(rawNumber);
                    questions.push({ value: valueFor(item) });
                }
                return "[[input]]";
            }
        );
        blocks.push(safeLayout);
        items.forEach((item) => {
            if (usedNumbers.has(String(item.number))) return;
            warnings.push(
                `${location}: item ${item.number} was missing from layout and was appended.`
            );
            blocks.push(
                `<p><strong>${escapeHtml(item.number)}</strong> ${escapeHtml(
                    item.stem
                )} [[input]]</p>`
            );
            questions.push({ value: valueFor(item) });
        });
        return;
    }

    if (
        ["diagram_label", "plan_map_labelling"].includes(kind) &&
        !getOptionLabels(group.options).length
    ) {
        warnings.push("Rasm/diagram qo'lda qo'shilsin");
    }
    items.forEach((item) => {
        blocks.push(
            buildNewItemHtml(kind, group, item, groupId, warnings, location)
        );
        questions.push({ value: valueFor(item) });
    });
};

export const jsonToPassages = (json) => {
    const warnings = [];
    const passages = toPassageList(json).map((passage, passageIndex) => {
        const questions = [];
        const testBlocks = [];
        (passage.groups || []).forEach((group, groupIndex) => {
            if (isNewGroupShape(group)) {
                appendNewGroup({
                    group,
                    blocks: testBlocks,
                    questions,
                    warnings,
                    groupId: `reading-${passageIndex}-${groupIndex}`,
                    location: `Passage ${passageIndex + 1}`,
                });
                return;
            }
            const instruction = String(group.instruction || "").trim();
            if (instruction) testBlocks.push(`<p>${escapeHtml(instruction)}</p>`);
            const type = normalizeGroupType(getGroupType(group));
            const groupId = `reading-${passageIndex}-${groupIndex}`;
            (group.items || []).forEach((item) => {
                testBlocks.push(
                    buildItemHtml(type, group, item, groupId, warnings)
                );
                questions.push({ value: getQuestionValue(type, group, item) });
            });
        });
        return {
            passageNumber: passage.passageNumber ?? passage.number ?? passageIndex + 1,
            ...(Array.isArray(passage.sourcePages)
                ? { sourcePages: passage.sourcePages }
                : {}),
            readingText: passage.readingHtml || "",
            testText: testBlocks.filter(Boolean).join(""),
            questions,
        };
    });
    return setWarnings(passages, warnings);
};

export const prepareReadingImport = (json) => {
    const imported = jsonToPassages(json);
    const warnings = Array.isArray(json?.warnings)
        ? json.warnings.filter(
            (warning) => typeof warning === "string" && warning.trim()
        )
        : [];
    warnings.push(...(imported.warnings || []));
    const importedCount = imported.length;
    if (importedCount !== 3) {
        warnings.push(`AI ${importedCount} ta passage qaytardi; aynan 3 ta kerak`);
    }
    return {
        passages: imported,
        warnings: [...new Set(warnings)],
        importedCount,
    };
};

export const getReadingImportWarnings = (passages) => {
    const warnings = [];
    if (passages.length !== 3) {
        warnings.push(`Reading testda ${passages.length} ta passage bor; 3 ta bo'lishi kerak`);
    }
    passages.forEach((passage, index) => {
        const passageNumber = passage.passageNumber ?? passage.number;
        if (passageNumber != null && passageNumber !== index + 1) {
            warnings.push(
                `Passage ${index + 1} is numbered ${passageNumber}; passage order must be 1, 2, 3.`
            );
        }
        const readingText = String(passage.readingText || "")
            .replace(/<[^>]*>/g, " ")
            .replace(/&nbsp;|&#160;|&#xA0;/gi, " ")
            .trim();
        if (!readingText) {
            warnings.push(`Passage ${index + 1} bo'sh qoldi`);
        } else if (!passage.questions?.length) {
            warnings.push(`Passage ${index + 1} da savol yo'q`);
        }
    });
    const questionCount = passages.reduce(
        (total, passage) => total + getWeightedQuestionCount(passage.testText),
        0
    );
    if (questionCount !== 40) {
        warnings.push(
            `Reading testda ${questionCount} ta savol bor; 40 ta bo'lishi kerak`
        );
    }
    const totalWords = passages.reduce((total, passage) => {
        const text = String(passage.readingText || "")
            .replace(/<[^>]*>/g, " ")
            .replace(/&nbsp;|&#160;|&#xA0;/gi, " ");
        return total + (text.match(/[A-Za-z0-9\u00C0-\u024F'’-]+/g) || []).length;
    }, 0);
    if (totalWords < 2150 || totalWords > 2750) {
        warnings.push(
            `Reading passage matnlari jami ${totalWords} ta so'z; me'yor 2150–2750.`
        );
    }
    return warnings;
};

export const getListeningImportWarnings = (parts) => {
    const warnings = [];
    if (parts.length !== 4) {
        warnings.push(`Listening testda ${parts.length} ta part bor; 4 ta bo'lishi kerak`);
    }
    parts.forEach((part, index) => {
        const count = getWeightedQuestionCount(part.questionHtml);
        if (count !== 10) {
            warnings.push(`Part ${index + 1} da ${count} ta savol bor; 10 ta bo'lishi kerak`);
        }
    });
    return warnings;
};

export const jsonToParts = (json) => {
    const warnings = [];
    const parts = toPartList(json).map((part, partIndex) => {
        const questions = [];
        const testBlocks = [];
        (part.groups || []).forEach((group, groupIndex) => {
            if (isNewGroupShape(group)) {
                appendNewGroup({
                    group,
                    blocks: testBlocks,
                    questions,
                    warnings,
                    groupId: `listening-${partIndex}-${groupIndex}`,
                    location: `Part ${partIndex + 1}`,
                });
                return;
            }
            const instruction = String(group.instruction || "").trim();
            if (instruction) testBlocks.push(`<p>${escapeHtml(instruction)}</p>`);
            const type = normalizeGroupType(getGroupType(group));
            if (typeof group.template === "string" && group.template) {
                if (!SUPPORTED_GROUP_TYPES.has(type)) {
                    warnings.push(
                        `Unsupported imported question type "${type || "unknown"}"; preserved as a completion template.`
                    );
                }
                const itemsByNumber = new Map(
                    (group.items || []).map((item) => [String(item.number), item])
                );
                const template = group.template.replace(
                    /\[\[(\d+)\]\]/g,
                    (_, number) => {
                        const item = itemsByNumber.get(number);
                        questions.push({
                            value:
                                item?.answer == null
                                    ? ""
                                    : String(item.answer).trim(),
                        });
                        return getCompletionToken("short", group);
                    }
                );
                testBlocks.push(template);
                return;
            }
            const groupId = `listening-${partIndex}-${groupIndex}`;
            (group.items || []).forEach((item) => {
                testBlocks.push(
                    buildItemHtml(type, group, item, groupId, warnings)
                );
                questions.push({ value: getQuestionValue(type, group, item) });
            });
        });
        return {
            transcript: part.transcript ?? null,
            questionHtml: testBlocks.filter(Boolean).join(""),
            questions,
        };
    });
    return setWarnings(parts, warnings);
};
