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
        return options.map((option) => {
            if (option && typeof option === "object") {
                return option.text ?? option.value ?? option.option ?? "";
            }
            return option;
        });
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
    String(group.type || group.kind || "")
        .toLowerCase()
        .replace(/[^a-z]/g, "");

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
    return aliases[normalized] || "";
};

const buildItemHtml = (type, group, item) => {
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

    let token = "";
    if (type === "tfng") {
        token = "[[tfng]]";
    } else if (type === "ynng") {
        token = "[[ynng]]";
    } else if (type === "short") {
        token = "[[input]]";
    } else if (type === "matching") {
        const options = getOptionTexts(group.options)
            .map(sanitizeTokenText)
            .map(escapeHtml)
            .join("|");
        token = `[[matching-headings:${options}]]`;
    } else if (type === "checkbox") {
        const options = getOptionTexts(group.options)
            .map(sanitizeTokenText)
            .map(escapeHtml)
            .join("|");
        const max = group.max ?? 2;
        token = `[[checkbox:${escapeHtml(max)}:${options}]]`;
    } else {
        return "";
    }

    return `<p><strong>${escapeHtml(item.number)}</strong> ${escapeHtml(
        item.stem
    )}</p><p>${token}</p>`;
};

const toPassageList = (json) => {
    if (Array.isArray(json)) {
        return json;
    }

    if (Array.isArray(json?.passages)) {
        return json.passages;
    }

    if (json?.passage && typeof json.passage === "object") {
        return [json.passage];
    }

    if (json && (json.readingHtml !== undefined || json.groups)) {
        return [json];
    }

    if (json?.data && typeof json.data === "object") {
        return toPassageList(json.data);
    }

    return [];
};

const toPartList = (json) => {
    if (Array.isArray(json)) {
        return json;
    }

    if (Array.isArray(json?.parts)) {
        return json.parts;
    }

    if (json?.data && typeof json.data === "object") {
        return toPartList(json.data);
    }

    return [];
};

export const jsonToPassages = (json) =>
    toPassageList(json).map((passage) => {
        const questions = [];
        const testBlocks = [];

        (passage.groups || []).forEach((group) => {
            const instruction = String(group.instruction || "").trim();
            if (instruction) {
                testBlocks.push(`<p>${escapeHtml(instruction)}</p>`);
            }

            const type = getGroupType(group);
            (group.items || []).forEach((item) => {
                testBlocks.push(buildItemHtml(type, group, item));
                const labels = getOptionTexts(group.options).map((label) =>
                    sanitizeTokenText(label)
                );
                const matchingAnswer = sanitizeTokenText(
                    getAnswerValue(item.answer)
                );
                questions.push({
                    value:
                        type === "matching"
                            ? labels.includes(matchingAnswer)
                                ? matchingAnswer
                                : ""
                            : type === "tfng" || type === "ynng"
                                ? normalizeChoiceAnswer(item.answer, type)
                                : getAnswerValue(item.answer),
                });
            });
        });

        return {
            readingText: passage.readingHtml || "",
            testText: testBlocks.filter(Boolean).join(""),
            questions,
        };
    });

export const prepareReadingImport = (json) => {
    const imported = jsonToPassages(json);
    const warnings = Array.isArray(json?.warnings)
        ? json.warnings.filter(
            (warning) => typeof warning === "string" && warning.trim()
        )
        : [];
    const importedCount = imported.length;

    if (importedCount > 3) {
        warnings.push(
            "AI 3 tadan ko'p passage qaytardi, faqat dastlabki 3 tasi olindi"
        );
    }

    const passages = imported.slice(0, 3);
    while (passages.length < 3) {
        passages.push({ readingText: "", testText: "", questions: [] });
    }

    return {
        passages,
        warnings: [...new Set(warnings)],
        importedCount,
    };
};

export const getReadingImportWarnings = (passages) => {
    const warnings = [];
    passages.forEach((passage, index) => {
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

    return warnings;
};

export const jsonToParts = (json) =>
    toPartList(json).map((part) => {
        const questions = [];
        const testBlocks = [];

        (part.groups || []).forEach((group) => {
            const instruction = String(group.instruction || "").trim();
            if (instruction) {
                testBlocks.push(`<p>${escapeHtml(instruction)}</p>`);
            }

            if (typeof group.template === "string" && group.template) {
                const itemsByNumber = new Map(
                    (group.items || []).map((item) => [
                        String(item.number),
                        item,
                    ])
                );
                const templateAnswers = [];
                const template = group.template.replace(
                    /\[\[(\d+)\]\]/g,
                    (_, number) => {
                        const item = itemsByNumber.get(number);
                        templateAnswers.push({
                            value:
                                item?.answer === null ||
                                item?.answer === undefined
                                    ? ""
                                    : String(item.answer),
                        });
                        return "[[input]]";
                    }
                );
                testBlocks.push(template);
                questions.push(...templateAnswers);
                return;
            }

            const type = getGroupType(group);
            (group.items || []).forEach((item) => {
                testBlocks.push(buildItemHtml(type, group, item));
                const labels = getOptionTexts(group.options).map((label) =>
                    sanitizeTokenText(label)
                );
                const matchingAnswer = sanitizeTokenText(
                    getAnswerValue(item.answer)
                );
                questions.push({
                    value:
                        type === "matching"
                            ? labels.includes(matchingAnswer)
                                ? matchingAnswer
                                : ""
                            : type === "tfng" || type === "ynng"
                                ? normalizeChoiceAnswer(item.answer, type)
                                : getAnswerValue(item.answer),
                });
            });
        });

        return {
            transcript: part.transcript ?? null,
            questionHtml: testBlocks.filter(Boolean).join(""),
            questions,
        };
    });
