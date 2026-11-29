import {
    getReadingImportWarnings,
    jsonToPassages,
    jsonToParts,
    prepareReadingImport,
} from "./importedTest";

describe("jsonToPassages", () => {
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
                    instruction: "Complete the form.",
                    template: "<table><tr><td>[[2]]</td><td>[[1]]</td></tr></table>",
                    items: [
                        { number: 1, stem: null, answer: "First answer" },
                        { number: 2, stem: null, answer: "Second answer" },
                    ],
                }],
            }],
        });

        expect(part.questionHtml).toBe(
            "<p>Complete the form.</p><table><tr><td>[[input]]</td><td>[[input]]</td></tr></table>"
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

describe("Reading import preparation", () => {
    test("pads a one-passage response to three fresh passages and reports warnings", () => {
        const result = prepareReadingImport({
            passages: [{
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
        expect(result.passages).toHaveLength(3);
        expect(result.passages[0].readingText).toBe("<p>Only passage</p>");
        expect(result.passages[1]).toEqual({
            readingText: "",
            testText: "",
            questions: [],
        });
        expect(result.passages[1]).not.toBe(result.passages[2]);
        expect(result.warnings).toContain("AI noted a question-number gap");
        expect(getReadingImportWarnings(result.passages)).toContain(
            "Passage 2 bo'sh qoldi"
        );
        expect(getReadingImportWarnings(result.passages)).toContain(
            "Reading testda 1 ta savol bor; 40 ta bo'lishi kerak"
        );
        expect(getReadingImportWarnings([{
            readingText: "<p>Text only</p>",
            questions: [],
        }])).toContain("Passage 1 da savol yo'q");
    });

    test("keeps only the first three passages and warns when AI returns more", () => {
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
        ]);
        expect(result.warnings).toContain(
            "AI 3 tadan ko'p passage qaytardi, faqat dastlabki 3 tasi olindi"
        );
    });

    test("counts checkbox question weight when checking the 40-question total", () => {
        const testText = [
            ...Array.from({ length: 38 }, () => "<p>[[input]]</p>"),
            "<p>[[checkbox:2:A|B|C|D|E]]</p>",
        ].join("");

        expect(
            getReadingImportWarnings([{
                readingText: "<p>Reading passage</p>",
                testText,
                questions: Array.from({ length: 39 }, () => ({ value: "" })),
            }])
        ).toEqual([]);
    });
});
