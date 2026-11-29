import { jsonToPassages, jsonToParts } from "./importedTest";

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
                    items: [{
                        number: 1,
                        stem: "<script>alert(1)</script>",
                        options: ["A | [heading]"],
                    }],
                },
                {
                    type: "checkbox",
                    max: 2,
                    items: [{
                        number: 2,
                        stem: "Pick <two>",
                        options: ["Choice [A]|B"],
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
});
