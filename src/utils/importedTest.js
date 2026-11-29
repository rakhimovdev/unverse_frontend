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
        const options = getOptionTexts(item.options ?? group.options)
            .map(sanitizeTokenText)
            .map(escapeHtml)
            .join("|");
        token = `[[matching-headings:${options}]]`;
    } else if (type === "checkbox") {
        const options = getOptionTexts(item.options ?? group.options)
            .map(sanitizeTokenText)
            .map(escapeHtml)
            .join("|");
        const max =
            item.max ??
            item.maxSelections ??
            item.maxAnswers ??
            group.max ??
            group.maxSelections ??
            group.maxAnswers ??
            2;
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
                questions.push({
                    value:
                        item.answer === null || item.answer === undefined
                            ? ""
                            : String(item.answer),
                });
            });
        });

        return {
            readingText: passage.readingHtml || "",
            testText: testBlocks.filter(Boolean).join(""),
            questions,
        };
    });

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
                questions.push({
                    value:
                        item.answer === null || item.answer === undefined
                            ? ""
                            : String(item.answer),
                });
            });
        });

        return {
            transcript: part.transcript ?? null,
            questionHtml: testBlocks.filter(Boolean).join(""),
            questions,
        };
    });
