const NUMBER_WORDS = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
};

const normalizeType = (value) =>
    String(value || "")
        .toLowerCase()
        .replace(/[^a-z]/g, "");

const normalizeOptions = (rawOptions, fallbackOptions = []) => {
    const options = String(rawOptions || "")
        .split(":")[0]
        .split("|")
        .map((option) => option.trim())
        .filter(Boolean);
    return options.length ? options : fallbackOptions;
};

const parseLimitValue = (value) => {
    const normalized = String(value || "").trim().toLowerCase();
    if (/^\d+$/.test(normalized)) return Number(normalized);
    return NUMBER_WORDS[normalized] || null;
};

export const parseWordLimit = (rawOptions = "", contextText = "") => {
    const raw = String(rawOptions || "");
    const context = String(contextText || "")
        .replace(/<[^>]*>/g, " ")
        .replace(/&nbsp;|&#160;|&#xA0;/gi, " ")
        .replace(/\s+/g, " ");
    const tokenLimit = raw.match(/(?:^|:)words?=(\d+)\b/i);
    if (tokenLimit) {
        return {
            wordLimit: Number(tokenLimit[1]),
            wordLimitAndNumber: /and[-_ ]?number/i.test(raw),
        };
    }

    if (/\bone\s+word\s+and\/or\s+(?:a\s+)?number\b/i.test(context)) {
        return { wordLimit: 1, wordLimitAndNumber: true };
    }

    const instructionLimit = context.match(
        /(?:NO MORE THAN|UP TO|A MAXIMUM OF)\s+(ONE|TWO|THREE|FOUR|FIVE|SIX|SEVEN|EIGHT|NINE|TEN|\d+)\s+WORDS?\b/i
    );
    if (!instructionLimit) return null;

    return {
        wordLimit: parseLimitValue(instructionLimit[1]),
        wordLimitAndNumber: /\band\/or\s+(?:a\s+)?number\b/i.test(context),
    };
};

export const formatWordLimit = ({ wordLimit, wordLimitAndNumber }) => {
    if (!wordLimit) return "";
    if (wordLimitAndNumber && wordLimit === 1) {
        return "ONE WORD AND/OR A NUMBER";
    }
    const word = wordLimit === 1 ? "WORD" : "WORDS";
    return `NO MORE THAN ${wordLimit} ${word}`;
};

export const parseMatchingOptions = (
    rawOptions,
    fallbackOptions = [],
    defaultReusable = true
) => {
    const [optionText = "", ...metadata] = String(rawOptions || "").split(":");
    const flags = metadata.flatMap((entry) => entry.split(",")).map((item) => item.trim());
    const explicitReusable = flags.includes("reusable");
    const explicitOnce = flags.includes("once");
    const group = flags.find((item) => item.startsWith("group="));
    const example = flags.find((item) => item.startsWith("example="));
    const options = normalizeOptions(optionText, fallbackOptions);

    return {
        options,
        reusable: explicitReusable
            ? true
            : explicitOnce
                ? false
                : defaultReusable,
        matchingGroupKey:
            group?.slice("group=".length) ||
            `${options.join("|")}:${defaultReusable ? "reusable" : "once"}`,
        exampleValue: example?.slice("example=".length) || "",
    };
};

export const parseExtendedQuestionToken = (
    rawToken,
    fallbackOptions = []
) => {
    const [rawType, rawOptions = ""] = String(rawToken || "").split(/:(.*)/s);
    const type = normalizeType(rawType);

    if (type === "matchingexample") {
        const matching = parseMatchingOptions(
            rawOptions,
            fallbackOptions,
            false
        );
        return {
            kind: "example",
            ...matching,
            countQuestion: false,
        };
    }

    const matchingTypes = {
        matching: { defaultReusable: true },
        match: { defaultReusable: true },
        matchinginformation: { defaultReusable: true },
        matchingheadings: { defaultReusable: false },
        headings: { defaultReusable: false },
        heading: { defaultReusable: false },
        matchingfeatures: { defaultReusable: true },
        matchingsentenceendings: { defaultReusable: false },
    };
    if (matchingTypes[type]) {
        return {
            kind: "select",
            includeEmpty: true,
            ...parseMatchingOptions(
                rawOptions,
                fallbackOptions,
                matchingTypes[type].defaultReusable
            ),
        };
    }

    if (type === "summarywithlist") {
        return {
            kind: "select",
            options: normalizeOptions(rawOptions, fallbackOptions),
            includeEmpty: true,
        };
    }

    if (
        type === "diagramlabel" &&
        String(rawOptions).split(":")[0].includes("|")
    ) {
        return {
            kind: "select",
            options: normalizeOptions(rawOptions),
            includeEmpty: true,
        };
    }

    return null;
};

export const getDisabledMatchingOptions = ({
    html,
    parseToken,
    answers,
    currentIndex,
    matchingGroupKey,
}) => {
    if (!matchingGroupKey) return [];
    const usedOptions = new Set();
    let questionIndex = 0;
    const tokenPattern = /\[\[([^\]]+)\]\]/g;
    let match;

    while ((match = tokenPattern.exec(String(html || "")))) {
        const parsed = parseToken(match[1]);
        if (!parsed) continue;
        if (parsed.countQuestion === false) continue;

        if (
            parsed.kind === "select" &&
            parsed.matchingGroupKey === matchingGroupKey &&
            questionIndex !== currentIndex
        ) {
            const answer = String(answers?.[questionIndex] || "").trim();
            if (answer) usedOptions.add(answer.toLowerCase());
        }
        questionIndex += 1;
    }

    return Array.from(usedOptions);
};

export const countAnswerWords = (value) => {
    const text = String(value || "").trim();
    return text ? text.split(/\s+/).length : 0;
};
