import {
    formatWordLimit,
    getDisabledMatchingOptions,
    parseExtendedQuestionToken,
    parseWordLimit,
} from "./questionTokenSupport";

describe("question token metadata", () => {
    test("parses numeric and one-word-and-number limits", () => {
        expect(parseWordLimit("words=2")).toEqual({
            wordLimit: 2,
            wordLimitAndNumber: false,
        });
        const oneWordAndNumber = parseWordLimit(
            "",
            "ONE WORD AND/OR A NUMBER"
        );
        expect(formatWordLimit(oneWordAndNumber)).toBe(
            "ONE WORD AND/OR A NUMBER"
        );
    });

    test("disables previously selected options only within a use-once group", () => {
        const html = [
            "[[matching-headings:i|ii:once:group=headings]]",
            "[[matching-headings:i|ii:once:group=headings]]",
            "[[matching-features:A|B:reusable:group=features]]",
        ].join(" ");
        const parseToken = (token) =>
            parseExtendedQuestionToken(token, ["A", "B", "C"]);

        expect(
            getDisabledMatchingOptions({
                html,
                parseToken,
                answers: ["i", "ii", "A"],
                currentIndex: 2,
                matchingGroupKey: "headings",
            })
        ).toEqual(["i", "ii"]);
        expect(
            getDisabledMatchingOptions({
                html,
                parseToken,
                answers: ["i", "ii", "A"],
                currentIndex: 2,
                matchingGroupKey: "features",
            })
        ).toEqual([]);
    });

    test("a prefilled matching example does not count as a question", () => {
        const parsed = parseExtendedQuestionToken(
            "matching-example:i|ii:example=i",
            []
        );
        expect(parsed.kind).toBe("example");
        expect(parsed.exampleValue).toBe("i");
        expect(parsed.countQuestion).toBe(false);
    });
});
