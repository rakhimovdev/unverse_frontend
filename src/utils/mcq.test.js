import {
    buildQuestionHtml,
    parseAnswerKey,
    parseQuestionText,
} from "./mcq";

const sampleQuestions = `24 What point does the writer make about learning English?
A Exposure to English is important.
B Children learn quickly.
C Schools should teach languages.
D It is too late to introduce English as a language of instruction in
schools.
25 What is Tsimpli suggesting about language learning?
A It should begin at home.
B Teachers need more training.
C Students benefit from practice.
D Schools should start earlier.`;

describe("MCQ import helpers", () => {
    test("parses sequential questions and joins wrapped option lines", () => {
        const parsed = parseQuestionText(sampleQuestions);

        expect(parsed.questions).toHaveLength(2);
        expect(parsed.questions[0].number).toBe(24);
        expect(parsed.questions[0].options).toHaveLength(4);
        expect(parsed.questions[0].options[3].text).toBe(
            "It is too late to introduce English as a language of instruction in schools."
        );
        expect(parsed.questions[1].number).toBe(25);
        expect(parsed.questions[1].options).toHaveLength(4);
        expect(parsed.questions.every((question) => !question.warning)).toBe(true);
    });

    test("parses answer keys from inline and multiline formats", () => {
        expect(parseAnswerKey("24-C, 25 D")).toEqual({
            24: "C",
            25: "D",
        });
        expect(parseAnswerKey("24-C\n25 D")).toEqual({
            24: "C",
            25: "D",
        });
    });

    test("builds escaped question markup with MCQ tokens", () => {
        const parsed = parseQuestionText(sampleQuestions);
        const html = buildQuestionHtml(parsed);

        expect(html).toContain(
            "<p><strong>24</strong> What point does the writer make about learning English?</p>"
        );
        expect(html).toContain(
            "[[mcq:Exposure to English is important.|Children learn quickly.|Schools should teach languages.|It is too late to introduce English as a language of instruction in schools.]]"
        );
        expect(buildQuestionHtml({
            intro: "",
            questions: [{
                number: 1,
                stem: "<script>",
                options: [{ letter: "A", text: "Choice [one]|two" }],
            }],
        })).toContain(
            "[[mcq:Choice (one)/two]]"
        );
        expect(html).not.toContain("<script>");
    });
});
