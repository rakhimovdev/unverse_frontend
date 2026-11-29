import "./mcq.css";

export const parseMcqOptions = (raw) => {
    const optionTexts = String(raw || "")
        .split("|")
        .map((option) => option.trim())
        .filter(Boolean);

    return {
        options: optionTexts.map((_, index) =>
            String.fromCharCode(65 + index)
        ),
        optionTexts,
    };
};

const escapeHtml = (value) =>
    String(value || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");

const normalizeLines = (raw) =>
    String(raw || "")
        .replace(/\r\n?/g, "\n")
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);

export const parseQuestionText = (raw) => {
    const intro = [];
    const questions = [];
    let currentQuestion = null;
    const questionLine = /^(\d+)\s+(.+)$/;
    const optionLine = /^\(?([A-Z])\)?[.)]?\s*(.*)$/;

    normalizeLines(raw).forEach((line) => {
        const questionMatch = line.match(questionLine);
        const nextNumber = currentQuestion
            ? Number(currentQuestion.number) + 1
            : null;

        if (
            questionMatch &&
            (!currentQuestion || Number(questionMatch[1]) === nextNumber)
        ) {
            currentQuestion = {
                number: Number(questionMatch[1]),
                stem: questionMatch[2].trim(),
                options: [],
            };
            questions.push(currentQuestion);
            return;
        }

        if (!currentQuestion) {
            intro.push(line);
            return;
        }

        const expectedLetter = String.fromCharCode(
            65 + currentQuestion.options.length
        );
        const optionMatch = line.match(optionLine);

        if (optionMatch && optionMatch[1] === expectedLetter) {
            currentQuestion.options.push({
                letter: optionMatch[1],
                text: optionMatch[2].trim(),
            });
            return;
        }

        if (currentQuestion.options.length) {
            const lastOption =
                currentQuestion.options[currentQuestion.options.length - 1];
            lastOption.text = `${lastOption.text} ${line}`.trim();
        } else {
            currentQuestion.stem = `${currentQuestion.stem} ${line}`.trim();
        }
    });

    return {
        intro: intro.join(" "),
        questions: questions.map((question) => ({
            ...question,
            warning:
                question.options.length !== 4
                    ? `Expected 4 options; found ${question.options.length}.`
                    : "",
        })),
    };
};

export const parseAnswerKey = (raw) => {
    const answers = {};
    const answerPattern = /(?:^|[\s,;])(\d+)\s*[-.)]?\s*([A-Z])\b/gi;
    let match;

    while ((match = answerPattern.exec(String(raw || "")))) {
        answers[match[1]] = match[2].toUpperCase();
    }

    return answers;
};

export const buildQuestionHtml = ({ intro, questions }) => {
    const blocks = [];

    if (intro) {
        blocks.push(`<p>${escapeHtml(intro)}</p>`);
    }

    (questions || []).forEach((question) => {
        const stem = `<p><strong>${escapeHtml(question.number)}</strong> ${escapeHtml(
            question.stem
        )}</p>`;
        const optionTexts = (question.options || []).map((option) =>
            String(option.text || "")
                .replace(/\|/g, "/")
                .replace(/\[/g, "(")
                .replace(/\]/g, ")")
        );

        blocks.push(stem);
        blocks.push(
            `<p>[[mcq:${optionTexts.map(escapeHtml).join("|")}]]</p>`
        );
    });

    return blocks.join("");
};
