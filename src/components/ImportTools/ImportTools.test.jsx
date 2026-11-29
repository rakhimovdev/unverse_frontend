import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react";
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
});
