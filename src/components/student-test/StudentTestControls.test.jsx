import React, { useEffect, useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";

import HighlightPopover from "./HighlightPopover";
import StudentTestNavigation from "./StudentTestNavigation";
import useAutoSubmitAtZero from "./useAutoSubmitAtZero";

function TimerHarness({ onExpire }) {
    const [seconds, setSeconds] = useState(1);
    useAutoSubmitAtZero(seconds, true, onExpire);
    useEffect(() => {
        const timer = setInterval(() => setSeconds((value) => value - 1), 1000);
        return () => clearInterval(timer);
    }, []);
    return <span>{seconds}</span>;
}

describe("student test controls", () => {
    test("navigation shows answered, review, and current question states", () => {
        const onToggleReview = jest.fn();
        render(
            <StudentTestNavigation
                moduleName="Reading"
                parts={[
                    {
                        count: 2,
                        answered: 1,
                        answers: ["A", ""],
                        startNumber: 1,
                    },
                ]}
                activePart={0}
                activeQuestion={1}
                reviewFlags={[[false, true]]}
                onSelectPart={jest.fn()}
                onSelectQuestion={jest.fn()}
                onToggleReview={onToggleReview}
                onMoveQuestion={jest.fn()}
            />
        );

        expect(screen.getByRole("button", { name: "Question 1, answered" })).toHaveClass("is-answered");
        expect(screen.getByRole("button", { name: /Question 2, unanswered, flagged for review/ })).toHaveClass("is-current", "is-review");
        expect(screen.getByRole("button", { name: "Remove review flag" })).toHaveAttribute("aria-pressed", "true");
    });

    test("timer invokes auto-submit once when it reaches zero", () => {
        jest.useFakeTimers();
        const onExpire = jest.fn();
        render(<TimerHarness onExpire={onExpire} />);

        act(() => {
            jest.advanceTimersByTime(1000);
        });

        expect(onExpire).toHaveBeenCalledTimes(1);
        jest.useRealTimers();
    });

    test("highlight popover exposes note and highlight actions", () => {
        const onAddNote = jest.fn();
        const onHighlight = jest.fn();
        render(
            <HighlightPopover
                top={10}
                left={10}
                onHighlight={onHighlight}
                onAddNote={onAddNote}
                onClear={jest.fn()}
                onMouseDown={(event) => event.preventDefault()}
            />
        );

        fireEvent.click(screen.getByRole("button", { name: "Add note" }));
        fireEvent.click(screen.getByRole("button", { name: "Yellow" }));
        expect(onAddNote).toHaveBeenCalledTimes(1);
        expect(onHighlight).toHaveBeenCalledWith("highlight-yellow");
    });
});
