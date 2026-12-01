import React, { useState } from "react";

import "./TestSettings.css";

function TestSettings({ fontSize, setFontSize, background, setBackground }) {
    const [open, setOpen] = useState(false);

    return (
        <div className="student-test-settings">
            <button
                type="button"
                className="test-icon-button student-test-settings__button"
                aria-expanded={open}
                onClick={() => setOpen((value) => !value)}
            >
                Settings
            </button>
            {open ? (
                <div className="student-test-settings__panel" role="group" aria-label="Test display settings">
                    <label>
                        Font size
                        <select value={fontSize} onChange={(event) => setFontSize(event.target.value)}>
                            <option value="s">S</option>
                            <option value="m">M</option>
                            <option value="l">L</option>
                        </select>
                    </label>
                    <label>
                        Background
                        <select value={background} onChange={(event) => setBackground(event.target.value)}>
                            <option value="white">White</option>
                            <option value="yellow">Light yellow</option>
                            <option value="dark">Dark</option>
                        </select>
                    </label>
                </div>
            ) : null}
        </div>
    );
}

export default TestSettings;
