import React from "react";

function HighlightPopover({ top, left, onHighlight, onAddNote, onClear, onMouseDown }) {
    return (
        <div
            className="highlight-toolbar"
            style={{ top, left }}
            role="toolbar"
            aria-label="Text selection tools"
            onMouseDown={onMouseDown}
        >
            <button className="highlight-btn highlight-yellow-btn" type="button" onClick={() => onHighlight("highlight-yellow")}>
                Yellow
            </button>
            <button className="highlight-btn highlight-green-btn" type="button" onClick={() => onHighlight("highlight-green")}>
                Green
            </button>
            <button className="highlight-btn highlight-pink-btn" type="button" onClick={() => onHighlight("highlight-pink")}>
                Pink
            </button>
            <button className="highlight-btn" type="button" onClick={onAddNote}>
                Add note
            </button>
            <button className="highlight-btn highlight-remove-btn" type="button" onClick={onClear}>
                Clear
            </button>
        </div>
    );
}

export default HighlightPopover;
