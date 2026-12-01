import React from "react";

import "./StudentTestNavigation.css";

function StudentTestNavigation({
    moduleName,
    parts,
    activePart,
    activeQuestion,
    reviewFlags,
    onSelectPart,
    onSelectQuestion,
    onToggleReview,
    onMoveQuestion,
}) {
    const active = parts[activePart] || { count: 0, answered: 0 };
    const partLabel = moduleName === "Listening" ? "Part" : "Part";

    return (
        <nav className="student-test-navigation" aria-label={`${moduleName} test navigation`}>
            <div className="student-test-navigation__parts">
                {parts.map((part, partIndex) => (
                    partIndex === activePart ? (
                        <div className="student-test-navigation__active" key={partIndex}>
                            <strong>{partLabel} {partIndex + 1}</strong>
                            <span>{part.answered} of {part.count}</span>
                            <div className="student-test-navigation__numbers">
                                {Array.from({ length: part.count }, (_, questionIndex) => {
                                    const current = questionIndex === activeQuestion;
                                    const answered = Boolean(part.answers?.[questionIndex]?.trim());
                                    const flagged = Boolean(reviewFlags[partIndex]?.[questionIndex]);
                                    return (
                                        <button
                                            type="button"
                                            key={questionIndex}
                                            className={[
                                                "student-test-navigation__number",
                                                answered ? "is-answered" : "",
                                                current ? "is-current" : "",
                                                flagged ? "is-review" : "",
                                            ].filter(Boolean).join(" ")}
                                            aria-label={`Question ${part.startNumber + questionIndex}${answered ? ", answered" : ", unanswered"}${flagged ? ", flagged for review" : ""}`}
                                            aria-current={current ? "step" : undefined}
                                            aria-pressed={flagged}
                                            onClick={() => onSelectQuestion(partIndex, questionIndex)}
                                        >
                                            {part.startNumber + questionIndex}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    ) : (
                        <button
                            type="button"
                            className="student-test-navigation__part"
                            key={partIndex}
                            onClick={() => onSelectPart(partIndex)}
                            aria-label={`${partLabel} ${partIndex + 1}, ${part.answered} of ${part.count} answered`}
                        >
                            <strong>{partLabel} {partIndex + 1}</strong>
                            <span>{part.answered} of {part.count}</span>
                        </button>
                    )
                ))}
            </div>
            <div className="student-test-navigation__actions">
                <button
                    type="button"
                    className="student-test-navigation__review"
                    aria-pressed={Boolean(reviewFlags[activePart]?.[activeQuestion])}
                    onClick={() => onToggleReview(activePart, activeQuestion)}
                >
                    {reviewFlags[activePart]?.[activeQuestion] ? "Remove review flag" : "Mark for review"}
                </button>
                <button
                    type="button"
                    className="test-icon-button"
                    onClick={() => onMoveQuestion(-1)}
                    aria-label="Previous question"
                >
                    ‹
                </button>
                <button
                    type="button"
                    className="test-icon-button"
                    onClick={() => onMoveQuestion(1)}
                    aria-label="Next question"
                >
                    ›
                </button>
            </div>
            <span className="student-test-navigation__sr-only" aria-live="polite">
                Part {activePart + 1}, {active.answered} of {active.count} answered
            </span>
        </nav>
    );
}

export default StudentTestNavigation;
