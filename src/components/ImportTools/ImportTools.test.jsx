import React from "react";
import { act, fireEvent, render, waitFor } from "@testing-library/react";
import axios from "../../Api/Axios";
import ImportTools from "./ImportTools";

jest.mock("../../Api/Axios", () => ({
    post: jest.fn(),
}));

test("passes AI warnings to the creator with the import response", async () => {
    const responseData = {
        passages: [],
        warnings: ["Passage 2 bo'sh qoldi"],
    };
    const onFileImport = jest.fn();
    axios.post.mockResolvedValue({ data: responseData });
    const { container } = render(
        <ImportTools
            module="reading"
            onTextImport={jest.fn()}
            onFileImport={onFileImport}
        />
    );

    fireEvent.change(container.querySelector('input[type="file"]'), {
        target: {
            files: [new File(["test"], "test.pdf", { type: "application/pdf" })],
        },
    });

    await waitFor(() => {
        expect(onFileImport).toHaveBeenCalledWith(
            responseData,
            responseData.warnings
        );
    });
    expect(axios.post.mock.calls[0][2]).toEqual({ timeout: 240000 });
});

test("retries analysis with the same uploaded file", async () => {
    const onRetryReady = jest.fn();
    const onFileImport = jest.fn();
    axios.post.mockResolvedValue({ data: { passages: [], warnings: [] } });
    const { container } = render(
        <ImportTools
            module="reading"
            onTextImport={jest.fn()}
            onFileImport={onFileImport}
            onRetryReady={onRetryReady}
        />
    );

    fireEvent.change(container.querySelector('input[type="file"]'), {
        target: {
            files: [new File(["test"], "retry.pdf", { type: "application/pdf" })],
        },
    });
    await waitFor(() => {
        expect(axios.post).toHaveBeenCalledTimes(1);
        expect(onFileImport).toHaveBeenCalledTimes(1);
        expect(container.querySelector(".ai-import-status")).toBeNull();
    });
    const retry = onRetryReady.mock.calls
        .map(([callback]) => callback)
        .reverse()
        .find((callback) => typeof callback === "function");

    await act(async () => {
        await retry();
    });

    await waitFor(() => expect(axios.post).toHaveBeenCalledTimes(2));
    expect(axios.post.mock.calls[0][1].get("file").name).toBe("retry.pdf");
    expect(axios.post.mock.calls[1][1].get("file").name).toBe("retry.pdf");
});

test("renders debug diagnostics in a collapsible panel and copies them", async () => {
    const diagnostics = {
        headingsFound: [{ number: 1, line: "READING PASSAGE 1", charPos: 0 }],
        sections: [{ number: 1, bodyChars: 20, blocks: [] }],
        mergedSections: [],
        textPreview: "sample",
    };
    const writeText = jest.fn().mockResolvedValue();
    const originalClipboard = navigator.clipboard;
    Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText },
    });
    axios.post.mockResolvedValue({
        data: { passages: [], diagnostics },
    });
    const { container, getByText, getByRole } = render(
        <ImportTools
            module="reading"
            onTextImport={jest.fn()}
            onFileImport={jest.fn()}
        />
    );

    fireEvent.change(container.querySelector('input[type="file"]'), {
        target: {
            files: [new File(["test"], "test.pdf", { type: "application/pdf" })],
        },
    });
    fireEvent.click(await waitFor(() => getByText("Copy JSON")));

    await waitFor(() => {
        expect(writeText).toHaveBeenCalledWith(
            JSON.stringify(diagnostics, null, 2)
        );
        expect(getByRole("button", { name: "Nusxalandi" })).toBeTruthy();
    });

    if (originalClipboard === undefined) {
        delete navigator.clipboard;
    } else {
        Object.defineProperty(navigator, "clipboard", {
            configurable: true,
            value: originalClipboard,
        });
    }
});
