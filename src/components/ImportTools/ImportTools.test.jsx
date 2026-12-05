import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react";
import axios from "../../Api/Axios";
import ImportTools from "./ImportTools";

jest.mock("../../Api/Axios", () => ({
    post: jest.fn(),
}));

test("extracts file text into the selected active editor without calling AI", async () => {
    const onTextExtract = jest.fn();
    axios.post.mockResolvedValue({
        data: { text: "Extracted source text", warnings: [] },
    });
    const { container, getByLabelText, getByRole } = render(
        <ImportTools
            module="reading"
            onTextImport={jest.fn()}
            onTextExtract={onTextExtract}
            onAiImport={jest.fn()}
            onImportAll={jest.fn()}
        />
    );

    fireEvent.change(getByLabelText(/Fayldan matnni/), {
        target: { value: "questions" },
    });
    fireEvent.change(container.querySelector('input[type="file"]'), {
        target: {
            files: [new File(["test"], "source.pdf", { type: "application/pdf" })],
        },
    });

    await waitFor(() => {
        expect(axios.post).toHaveBeenCalledWith(
            "/admin/tests/extract-text",
            expect.any(FormData),
            { timeout: 120000 }
        );
        expect(onTextExtract).toHaveBeenCalledWith(
            "Extracted source text",
            "questions"
        );
    });
    expect(axios.post.mock.calls[0][1].get("file").name).toBe("source.pdf");
    expect(getByRole("button", { name: "AI import" })).toBeTruthy();
});

test("retains the manual question text import flow", () => {
    const onTextImport = jest.fn();
    const { getByRole, getByPlaceholderText } = render(
        <ImportTools
            module="reading"
            onTextImport={onTextImport}
            onTextExtract={jest.fn()}
            onAiImport={jest.fn()}
            onImportAll={jest.fn()}
        />
    );

    fireEvent.click(getByRole("button", { name: "Savollarni matndan import qilish" }));
    fireEvent.change(getByPlaceholderText(/24 Savol matni/), {
        target: { value: "24 Question text?\nA First\nB Second\nC Third\nD Fourth" },
    });
    fireEvent.click(getByRole("button", { name: "1 ta savolni qo'shish" }));

    expect(onTextImport).toHaveBeenCalledWith(
        expect.objectContaining({ questions: [expect.objectContaining({ number: 24 })] }),
        {}
    );
});
