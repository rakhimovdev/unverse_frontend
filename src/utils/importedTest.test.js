import {
    getReadingImportWarnings,
    jsonToPassages,
    jsonToParts,
    prepareReadingImport,
} from "./importedTest";

const OFFICIAL_KINDS = [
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
];

const makeNewGroup = (kind, number, overrides = {}) => {
    const optionLabels = ["A", "B", "C", "D", "E"];
    const usesList = [
        "matching_information",
        "matching_headings",
        "matching_features",
        "matching_sentence_endings",
        "summary_completion_list",
        "diagram_label",
    ].includes(kind);
    const listLabels = kind === "matching_headings"
        ? ["i", "ii", "iii"]
        : optionLabels.slice(0, 3);
    const options = usesList
        ? listLabels.map((label) => ({
            label,
            text: `Option ${label}`,
        }))
        : kind === "mcq_multi"
            ? optionLabels.map((label) => ({ label, text: `Option ${label}` }))
            : null;
    const layoutByKind = {
        summary_completion: `<p>Summary [[${number}]]</p>`,
        note_completion: `<ul><li>Note [[${number}]]</li></ul>`,
        table_completion: `<table><tbody><tr><td>Table [[${number}]]</td></tr></tbody></table>`,
        flowchart_completion: `<p>Start <strong>[[${number}]]</strong> end</p>`,
        form_completion: `<p>Name: [[${number}]]</p>`,
    };
    const itemOptions = kind === "mcq" ? ["North", "South", "East", "West"] : null;
    const answerByKind = {
        mcq: "B",
        mcq_multi: "A, C",
        tfng: "Not Given",
        ynng: "Yes",
        matching_information: "A",
        matching_headings: "ii",
        matching_features: "B",
        matching_sentence_endings: "C",
        sentence_completion: "June",
        summary_completion: "river",
        summary_completion_list: "B",
        note_completion: "wood",
        table_completion: "five",
        flowchart_completion: "cooling",
        form_completion: "Alex",
        diagram_label: "C",
        plan_map_labelling: "Main entrance",
        short_answer: "Town Hall",
    };
    return {
        kind,
        range: { from: number, to: number },
        instruction: `Instruction for ${kind}. ONE WORD ONLY.`,
        wordLimit: "ONE WORD ONLY",
        options,
        reusable: kind === "matching_features" || kind === "matching_information"
            ? true
            : kind.startsWith("matching_")
                ? false
                : null,
        max: kind === "mcq_multi" ? 2 : null,
        layout: layoutByKind[kind] || null,
        example: null,
        items: [{
            number,
            stem: `Question ${number} stem`,
            options: itemOptions,
            answer: answerByKind[kind],
        }],
        ...overrides,
    };
};

describe("jsonToPassages", () => {
    test("keeps PDF page references attached to their passage", () => {
        const [passage] = jsonToPassages({
            passages: [{
                passageNumber: 2,
                sourcePages: [5, 6],
                readingHtml: "<p>Passage text</p>",
                groups: [],
            }],
        });

        expect(passage.sourcePages).toEqual([5, 6]);
    });

    test("converts grouped MCQ, TFNG, and short-answer items in token order", () => {
        const result = jsonToPassages({
            passage: {
                readingHtml: "<p>Reading text</p>",
                groups: [
                    {
                        type: "mcq",
                        instruction: "Choose one answer.",
                        items: [
                            {
                                number: 24,
                                stem: "Which statement is correct?",
                                options: ["Option A", "Option B"],
                                answer: "B",
                            },
                        ],
                    },
                    {
                        type: "tfng",
                        instruction: "Do the following statements agree?",
                        items: [
                            {
                                number: 25,
                                stem: "The text gives this information.",
                                answer: "True",
                            },
                        ],
                    },
                    {
                        type: "short",
                        instruction: "Complete the sentence.",
                        items: [
                            {
                                number: 26,
                                stem: "The process takes",
                                answer: null,
                            },
                        ],
                    },
                ],
            },
        });

        expect(result).toEqual([
            {
                passageNumber: 1,
                readingText: "<p>Reading text</p>",
                testText:
                    "<p>Choose one answer.</p><p><strong>24</strong> Which statement is correct?</p><p>[[mcq:Option A|Option B]]</p><p>Do the following statements agree?</p><p><strong>25</strong> The text gives this information.</p><p>[[tfng]]</p><p>Complete the sentence.</p><p><strong>26</strong> The process takes</p><p>[[input]]</p>",
                questions: [
                    { value: "B" },
                    { value: "True" },
                    { value: "" },
                ],
            },
        ]);
    });

    test("escapes question content and sanitizes token option delimiters", () => {
        const [passage] = jsonToPassages({
            readingHtml: "",
            groups: [
                {
                    type: "matching",
                    options: ["A | [heading]"],
                    items: [{
                        number: 1,
                        stem: "<script>alert(1)</script>",
                    }],
                },
                {
                    type: "checkbox",
                    max: 2,
                    options: ["Choice [A]|B"],
                    items: [{
                        number: 2,
                        stem: "Pick <two>",
                        answer: null,
                    }],
                },
            ],
        });

        expect(passage.testText).toContain(
            "&lt;script&gt;alert(1)&lt;/script&gt;"
        );
        expect(passage.testText).toContain(
            "[[matching-headings:A / (heading)]]"
        );
        expect(passage.testText).toContain(
            "[[checkbox:2:Choice (A)/B]]"
        );
        expect(passage.questions).toEqual([{ value: "" }, { value: "" }]);
    });

    test("maps IELTS matching and completion groups into option-aware tokens", () => {
        const [passage] = jsonToPassages({
            passages: [{
                readingHtml: "<p>Text</p>",
                groups: [
                    {
                        type: "matching_information",
                        options: ["A", "B"],
                        items: [{ number: 1, stem: "Find the detail", answer: "B" }],
                    },
                    {
                        type: "matching_headings",
                        options: ["i", "ii"],
                        items: [{ number: 2, stem: "Choose a heading", answer: "ii" }],
                    },
                    {
                        type: "matching_features",
                        options: ["A", "B"],
                        items: [{ number: 3, stem: "Choose a person", answer: "A" }],
                    },
                    {
                        type: "matching_sentence_endings",
                        options: ["A", "B"],
                        items: [{ number: 4, stem: "Finish the sentence", answer: "A" }],
                    },
                    {
                        type: "summary_with_list",
                        options: ["A", "B", "C"],
                        items: [{ number: 5, stem: "Complete the summary", answer: "C" }],
                    },
                    {
                        type: "note",
                        instruction: "NO MORE THAN TWO WORDS",
                        items: [{ number: 6, stem: "The result was", answer: "rapid change" }],
                    },
                    {
                        type: "diagram_label",
                        options: ["A", "B", "C"],
                        items: [{ number: 7, stem: "Label the diagram", answer: "B" }],
                    },
                ],
            }],
        });

        expect(passage.testText).toContain("[[matching-information:A|B:reusable:");
        expect(passage.testText).toContain("[[matching-headings:i|ii:once:");
        expect(passage.testText).toContain("[[matching-features:A|B:reusable:");
        expect(passage.testText).toContain("[[matching-sentence-endings:A|B:once:");
        expect(passage.testText).toContain("[[summary-with-list:A|B|C]]");
        expect(passage.testText).toContain("[[note:words=2]]");
        expect(passage.testText).toContain("[[diagram-label:A|B|C]]");
        expect(passage.questions.map((question) => question.value)).toEqual([
            "B", "ii", "A", "A", "C", "rapid change", "B",
        ]);
    });

    test("uses exact frontend tokens for unified matching and completion kinds", () => {
        const [passage] = jsonToPassages({
            passages: [{
                passageNumber: 1,
                readingHtml: "<p>Reading text</p>",
                groups: [
                    {
                        kind: "matching_information",
                        range: { from: 1, to: 2 },
                        instruction: "Which paragraph?",
                        reusable: true,
                        options: [{ label: "A", text: "First" }, { label: "B", text: "Second" }],
                        items: [
                            { number: 1, stem: "First fact", answer: "A" },
                            { number: 2, stem: "Second fact", answer: "B" }
                        ]
                    },
                    {
                        kind: "sentence_completion",
                        range: { from: 3, to: 3 },
                        instruction: "NO MORE THAN TWO WORDS",
                        wordLimit: "2",
                        items: [{ number: 3, stem: "Complete", answer: "short answer" }]
                    }
                ]
            }]
        });

        expect(passage.testText).toContain("[[matching-information:A|B:reusable:");
        expect(passage.testText).toContain("[[sentence:words=2]]");
    });

    test("surfaces unsupported imported question types instead of dropping them", () => {
        const result = jsonToPassages({
            passages: [{
                groups: [{
                    type: "future_type",
                    items: [{ number: 1, stem: "Question", answer: null }],
                }],
            }],
        });
        expect(result[0].testText).toContain("[[input]]");
        expect(result.warnings).toEqual([
            'Unsupported imported question type "futuretype"; inserted as a text answer.',
        ]);
    });
});

describe("jsonToParts", () => {
    test("converts Listening MCQ, TFNG, short, checkbox, and matching groups", () => {
        const [part] = jsonToParts({
            parts: [
                {
                    transcript: "Part transcript",
                    groups: [
                        {
                            type: "mcq",
                            instruction: "Choose one answer.",
                            items: [{
                                number: 1,
                                stem: "Where will they meet?",
                                options: ["At the station", "At the library"],
                                answer: "B",
                            }],
                        },
                        {
                            type: "tfng",
                            instruction: "Do the statements agree?",
                            items: [{
                                number: 2,
                                stem: "The meeting is at noon.",
                                answer: "Not Given",
                            }],
                        },
                        {
                            type: "short",
                            instruction: "Complete the note.",
                            items: [{
                                number: 3,
                                stem: null,
                                answer: "Tuesday",
                            }],
                        },
                        {
                            type: "checkbox",
                            max: 2,
                            options: ["A | B", "C [D]"],
                            items: [{
                                number: 4,
                                stem: "Choose two.",
                                answer: "A, C",
                            }],
                        },
                        {
                            type: "matching",
                            options: ["First heading", "Second heading"],
                            items: [{
                                number: 5,
                                stem: "Paragraph A",
                                answer: "First heading",
                            }],
                        },
                    ],
                },
            ],
        });

        expect(part.transcript).toBe("Part transcript");
        expect(part.questionHtml).toBe(
            "<p>Choose one answer.</p><p><strong>1</strong> Where will they meet?</p><p>[[mcq:At the station|At the library]]</p>" +
                "<p>Do the statements agree?</p><p><strong>2</strong> The meeting is at noon.</p><p>[[tfng]]</p>" +
                "<p>Complete the note.</p><p><strong>3</strong> </p><p>[[input]]</p>" +
                "<p><strong>4</strong> Choose two.</p><p>[[checkbox:2:A / B|C (D)]]</p>" +
                "<p><strong>5</strong> Paragraph A</p><p>[[matching-headings:First heading|Second heading]]</p>"
        );
        expect(part.questions).toEqual([
            { value: "B" },
            { value: "Not Given" },
            { value: "Tuesday" },
            { value: "A, C" },
            { value: "First heading" },
        ]);
    });

    test("keeps completion templates and orders answers by marker position", () => {
        const [part] = jsonToParts({
            parts: [{
                transcript: null,
                groups: [{
                    type: "short",
                    instruction: "ONE WORD AND/OR A NUMBER",
                    template: "<table><tr><td>[[2]]</td><td>[[1]]</td></tr></table>",
                    wordLimit: 1,
                    wordLimitAndNumber: true,
                    items: [
                        { number: 1, stem: null, answer: "First answer" },
                        { number: 2, stem: null, answer: "Second answer" },
                    ],
                }],
            }],
        });
        expect(part.questionHtml).toBe(
            "<p>ONE WORD AND/OR A NUMBER</p><table><tr><td>[[input:words=1:and-number]]</td><td>[[input:words=1:and-number]]</td></tr></table>"
        );
        expect(part.questions).toEqual([
            { value: "Second answer" },
            { value: "First answer" },
        ]);
    });

    test("uses shared matching and checkbox options and normalizes answer values", () => {
        const [part] = jsonToParts({
            parts: [{
                groups: [
                    {
                        type: "mcq",
                        items: [{
                            number: 1,
                            stem: "Choose one.",
                            options: ["Option A", "Option B"],
                            answer: "B",
                        }],
                    },
                    {
                        type: "tfng",
                        items: [{
                            number: 2,
                            stem: "Is this true?",
                            answer: "T/F",
                        }],
                    },
                    {
                        type: "ynng",
                        items: [{
                            number: 3,
                            stem: "Does the writer agree?",
                            answer: "Y",
                        }],
                    },
                    {
                        type: "short",
                        items: [{
                            number: 4,
                            stem: "Complete the note.",
                            answer: "  Main Hall ",
                        }],
                    },
                    {
                        type: "matching",
                        options: ["i", "ii"],
                        items: [
                            {
                                number: 5,
                                stem: "Paragraph A",
                                options: ["Wrong item-level option"],
                                answer: "ii",
                            },
                            {
                                number: 6,
                                stem: "Paragraph B",
                                answer: "unknown",
                            },
                        ],
                    },
                    {
                        type: "checkbox",
                        max: 2,
                        options: ["A", "B", "C", "D", "E"],
                        items: [{
                            number: 7,
                            stem: "Choose two.",
                            options: ["Wrong item-level option"],
                            answer: "A, C",
                        }],
                    },
                ],
            }],
        });

        expect(part.questionHtml).toContain(
            "[[matching-headings:i|ii]]"
        );
        expect(part.questionHtml).toContain(
            "[[checkbox:2:A|B|C|D|E]]"
        );
        expect(part.questions).toEqual([
            { value: "B" },
            { value: "True" },
            { value: "Yes" },
            { value: "Main Hall" },
            { value: "ii" },
            { value: "" },
            { value: "A, C" },
        ]);
    });
});

describe("new unified import group shape", () => {
    test("builds ordered Reading HTML and answers for all 18 official kinds", () => {
        const groups = OFFICIAL_KINDS.map((kind, index) =>
            makeNewGroup(kind, index + 1)
        );
        groups[0].example = { text: "Sample question", answer: "A" };
        const [passage] = jsonToPassages({
            passages: [{ readingHtml: "<p>Reading</p>", groups }],
        });

        expect((passage.testText.match(/<strong>Questions /g) || [])).toHaveLength(18);
        expect(passage.testText).toContain(
            "<p><em>Example: Sample question — A</em></p>"
        );
        expect(passage.testText).toContain("[[mcq:North|South|East|West]]");
        expect(passage.testText).toContain("[[checkbox:2:A|B|C|D|E");
        expect(passage.testText).toContain("[[tfng]]");
        expect(passage.testText).toContain("[[ynng]]");
        expect(passage.testText).toContain("[[matching-headings:i|ii|iii");
        expect(passage.testText).toContain("<table><tbody><tr><td>Table [[input]]");
        expect(passage.testText).toContain("<ul><li>Note [[input]]</li></ul>");
        expect(passage.testText).toContain("<p><strong>18</strong> Question 18 stem [[input]]</p>");
        expect(passage.questions.map(({ value }) => value)).toEqual([
            "B",
            "A, C",
            "Not Given",
            "Yes",
            "A",
            "ii",
            "B",
            "C",
            "June",
            "river",
            "B",
            "wood",
            "five",
            "cooling",
            "Alex",
            "C",
            "Main entrance",
            "Town Hall",
        ]);
        expect(passage.testText).toContain("Questions 1–1");
    });

    test("renders matching lists, reusable guidance, and validates labels", () => {
        const [passage] = jsonToPassages({
            passages: [{
                groups: [
                    makeNewGroup("matching_headings", 1, {
                        reusable: false,
                        items: [{
                            number: 1,
                            stem: "Paragraph A",
                            options: null,
                            answer: "wrong",
                        }],
                    }),
                    makeNewGroup("matching_features", 2, {
                        reusable: true,
                    }),
                ],
            }],
        });

        expect(passage.testText).toContain("<strong>i</strong> Option i");
        expect(passage.testText).toContain("<em>Each option may be used only once.</em>");
        expect(passage.testText).toContain("<em>You may use any option more than once.</em>");
        expect(passage.testText).toContain("[[matching-headings:i|ii|iii:once:");
        expect(passage.questions.map(({ value }) => value)).toEqual(["", "B"]);
    });

    test("sanitizes layouts, maps gaps by question number, and appends uncovered items", () => {
        const imported = jsonToParts({
            parts: [{
                groups: [makeNewGroup("table_completion", 1, {
                    range: { from: 1, to: 4 },
                    layout:
                        '<table onclick="evil()"><tbody><tr><td>[[2]]</td><td><script>alert(1)</script>[[1]]</td><td>[[3]]</td></tr></tbody></table>',
                    items: [
                        { number: 1, stem: "First", options: null, answer: "one" },
                        { number: 2, stem: "Second", options: null, answer: "two" },
                        { number: 4, stem: "Unplaced", options: null, answer: "four" },
                    ],
                })],
            }],
        });
        const [part] = imported;

        expect(part.questionHtml).toContain("<table><tbody><tr><td>[[input]]</td>");
        expect(part.questionHtml).not.toMatch(/onclick|script|alert/);
        expect(part.questionHtml).toContain("<strong>4</strong> Unplaced [[input]]");
        expect(part.questions.map(({ value }) => value)).toEqual([
            "two",
            "one",
            "",
            "four",
        ]);
        expect(imported.warnings).toEqual(expect.arrayContaining([
            expect.stringContaining("layout gap 3 has no matching item"),
            expect.stringContaining("item 4 was missing from layout and was appended"),
        ]));
    });

    test("removes printed dots, underscores, and ellipses around layout tokens", () => {
        const [part] = jsonToParts({
            parts: [{
                groups: [makeNewGroup("note_completion", 1, {
                    range: { from: 1, to: 3 },
                    layout: "<p>[[1]] ....... [[2]] ______ [[3]] …</p>",
                    items: [1, 2, 3].map((number) => ({
                        number,
                        stem: null,
                        options: null,
                        answer: `answer ${number}`,
                    })),
                })],
            }],
        });

        expect(part.questionHtml).toBe(
            "<p><strong>Questions 1–3</strong></p><p>Instruction for note_completion. ONE WORD ONLY.</p><p>[[input]] [[input]] [[input]]</p>"
        );
        expect(part.questionHtml).not.toMatch(/[.…_]{3,}/);
    });

    test("warns for missing answers and unknown kinds while keeping a fallback token", () => {
        const imported = jsonToPassages({
            passages: [{
                groups: [
                    makeNewGroup("short_answer", 1, {
                        items: [{
                            number: 1,
                            stem: "Where?",
                            options: null,
                            answer: null,
                        }],
                    }),
                    makeNewGroup("future_kind", 2),
                ],
            }],
        });

        expect(imported[0].testText).toContain("[[input]]");
        expect(imported.warnings).toEqual(expect.arrayContaining([
            expect.stringContaining("savol 1: javob ko'rsatilmagan"),
            expect.stringContaining('Unsupported imported question type "future_kind"'),
        ]));
    });
});

describe("Reading import preparation", () => {
    test("does not pad a partial response with fabricated empty passages", () => {
        const result = prepareReadingImport({
            passages: [{
                number: 1,
                readingHtml: "<p>Only passage</p>",
                groups: [{
                    type: "short",
                    items: [{
                        number: 1,
                        stem: "What?",
                        answer: "Answer",
                    }],
                }],
            }],
            warnings: ["AI noted a question-number gap"],
        });

        expect(result.importedCount).toBe(1);
        expect(result.passages).toHaveLength(1);
        expect(result.passages[0].readingText).toBe("<p>Only passage</p>");
        expect(result.passages[0].passageNumber).toBe(1);
        expect(result.warnings).toContain(
            "AI 1 ta passage qaytardi; aynan 3 ta kerak"
        );
        expect(result.warnings).toContain("AI noted a question-number gap");
        expect(getReadingImportWarnings(result.passages)).toContain(
            "Reading testda 1 ta passage bor; 3 ta bo'lishi kerak"
        );
        expect(getReadingImportWarnings(result.passages)).toContain(
            "Reading testda 1 ta savol bor; 40 ta bo'lishi kerak"
        );
        expect(getReadingImportWarnings([{
            readingText: "<p>Text only</p>",
            questions: [],
        }])).toContain("Passage 1 da savol yo'q");
    });

    test("keeps all passages in memory and warns when AI returns more than three", () => {
        const result = prepareReadingImport({
            passages: [
                { readingHtml: "One", groups: [] },
                { readingHtml: "Two", groups: [] },
                { readingHtml: "Three", groups: [] },
                { readingHtml: "Four", groups: [] },
            ],
        });

        expect(result.passages.map((passage) => passage.readingText)).toEqual([
            "One",
            "Two",
            "Three",
            "Four",
        ]);
        expect(result.warnings).toContain(
            "AI 4 ta passage qaytardi; aynan 3 ta kerak"
        );
    });

    test("reports passage identifiers that do not match their source order", () => {
        expect(
            getReadingImportWarnings([
                { passageNumber: 2, readingText: "First" },
                { passageNumber: 1, readingText: "Second" },
                { passageNumber: 3, readingText: "Third" },
            ])
        ).toContain("Passage 1 is numbered 2; passage order must be 1, 2, 3.");
    });

    test("counts checkbox question weight when checking the 40-question total", () => {
        const testText = [
            ...Array.from({ length: 36 }, () => "<p>[[input]]</p>"),
            "<p>[[checkbox:2:A|B|C|D|E]]</p>",
        ].join("");

        const longPassage = `<p>${Array(2160).fill("word").join(" ")}</p>`;
        expect(
            getReadingImportWarnings([
                {
                    readingText: longPassage,
                    testText,
                    questions: Array.from({ length: 37 }, () => ({ value: "" })),
                },
                {
                    readingText: "<p>Another passage</p>",
                    testText: "<p>[[input]]</p>",
                    questions: [{ value: "" }],
                },
                {
                    readingText: "<p>Final passage</p>",
                    testText: "<p>[[input]]</p>",
                    questions: [{ value: "" }],
                },
            ])
        ).toEqual([]);
    });
});
