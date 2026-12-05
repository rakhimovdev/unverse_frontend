import React, { useRef, useState } from "react";
import axios from "../../Api/Axios";
import {
    parseAnswerKey,
    parseQuestionText,
} from "../../utils/mcq";
import "./ImportTools.css";

const getErrorMessage = (error) => {
    const responseData = error.response?.data;
    return (
        (typeof responseData === "string" ? responseData : "") ||
        responseData?.message ||
        responseData?.error ||
        responseData?.detail ||
        error.message ||
        "Faylni import qilishda xatolik yuz berdi."
    );
};

function ImportTools({
    module,
    onTextImport,
    onTextExtract,
    answersText = "",
    onAnswersTextChange,
    onAiImport,
    onImportAll,
    aiImportDisabled = false,
    importAllDisabled = false,
    isAiImporting = false,
}) {
    const [showBulkImport, setShowBulkImport] = useState(false);
    const [bulkQuestionText, setBulkQuestionText] = useState("");
    const [bulkAnswerText, setBulkAnswerText] = useState("");
    const [isExtracting, setIsExtracting] = useState(false);
    const [aiImportError, setAiImportError] = useState("");
    const [extractTarget, setExtractTarget] = useState("passage");
    const fileInputRef = useRef(null);

    const importedQuestions = parseQuestionText(bulkQuestionText);
    const importedAnswers = parseAnswerKey(bulkAnswerText);

    const handleTextImport = () => {
        onTextImport(importedQuestions, importedAnswers);
        setBulkQuestionText("");
        setBulkAnswerText("");
        setShowBulkImport(false);
    };

    const processTextFile = async (file) => {
        if (!file) return;

        setAiImportError("");
        const extension = file.name.split(".").pop()?.toLowerCase();
        if (!["docx", "pdf", "txt"].includes(extension)) {
            setAiImportError(
                "Faqat .docx, .pdf yoki .txt fayl yuklang."
            );
            return;
        }

        setIsExtracting(true);
        try {
            const formData = new FormData();
            formData.append("file", file);
            const response = await axios.post(
                "/admin/tests/extract-text",
                formData,
                { timeout: 120000 }
            );
            const text = response.data?.text;
            if (typeof text !== "string" || !text.trim()) {
                throw new Error("Fayldan foydalanish mumkin bo'lgan matn topilmadi.");
            }
            onTextExtract(text, extractTarget);
        } catch (error) {
            setAiImportError(getErrorMessage(error));
        } finally {
            setIsExtracting(false);
        }
    };

    const handleTextFileImport = async (event) => {
        const file = event.target.files?.[0];
        if (!file) return;
        await processTextFile(file);
        event.target.value = "";
    };

    return (
        <section className="bulk-import-panel">
            <div className="bulk-import-heading">
                <button
                    className="bulk-import-toggle"
                    type="button"
                    aria-expanded={showBulkImport}
                    onClick={() => setShowBulkImport((visible) => !visible)}
                >
                    Savollarni matndan import qilish
                </button>
                <button
                    className="bulk-import-submit ai-import-button"
                    type="button"
                    disabled={aiImportDisabled || isAiImporting}
                    onClick={onAiImport}
                >
                    {isAiImporting ? "AI import qilmoqda..." : "AI import"}
                </button>
                <button
                    className="bulk-import-submit"
                    type="button"
                    disabled={isAiImporting || importAllDisabled}
                    onClick={onImportAll}
                >
                    Import all {module === "reading" ? "passages" : "parts"}
                </button>
                <label className="text-extract-select">
                    Fayldan matnni:
                    <select
                        value={extractTarget}
                        onChange={(event) => setExtractTarget(event.target.value)}
                    >
                        <option value="passage">{module === "reading" ? "Passage" : "Transcript"} ga</option>
                        <option value="questions">Questions ga</option>
                    </select>
                </label>
                <button
                    className="bulk-import-submit text-extract-button"
                    type="button"
                    disabled={isExtracting}
                    onClick={() => fileInputRef.current?.click()}
                >
                    {isExtracting ? "Matn chiqarilmoqda..." : "Matnni fayldan chiqarish"}
                </button>
                <input
                    ref={fileInputRef}
                    className="ai-import-file-input"
                    type="file"
                    accept=".docx,.pdf,.txt"
                    onChange={handleTextFileImport}
                />
            </div>
            {isAiImporting && (
                <p className="ai-import-status" role="status">
                    Joriy passage/part alohida AI orqali qayta ishlanmoqda.
                </p>
            )}
            {isExtracting && (
                <p className="ai-import-status" role="status">
                    Fayl matni ajratilmoqda. Fayl AI xizmatiga yuborilmaydi.
                </p>
            )}
            {aiImportError && (
                <p className="ai-import-error" role="alert">
                    {aiImportError}
                </p>
            )}
            {onAnswersTextChange && (
                <label className="import-answer-key">
                    Answer key (optional)
                    <textarea
                        rows={2}
                        value={answersText}
                        onChange={(event) => onAnswersTextChange(event.target.value)}
                        placeholder="1. A, 2. C ..."
                    />
                </label>
            )}
            {showBulkImport && (
                <div className="bulk-import-content">
                    <label>
                        Savollar
                        <textarea
                            value={bulkQuestionText}
                            onChange={(event) =>
                                setBulkQuestionText(event.target.value)
                            }
                            placeholder={"24 Savol matni?\nA Variant A\nB Variant B\nC Variant C\nD Variant D"}
                        />
                    </label>
                    <label>
                        Javoblar (ixtiyoriy)
                        <textarea
                            value={bulkAnswerText}
                            onChange={(event) =>
                                setBulkAnswerText(event.target.value)
                            }
                            placeholder="24-C, 25-D"
                            rows={2}
                        />
                    </label>
                    {importedQuestions.questions.length > 0 && (
                        <ul className="bulk-import-preview">
                            {importedQuestions.questions.map((question) => (
                                <li key={question.number}>
                                    <strong>{question.number}</strong>
                                    <span>{question.stem}</span>
                                    <span>{question.options.length} options</span>
                                    <span>
                                        Answer: {importedAnswers[question.number] || "—"}
                                    </span>
                                    {question.warning && (
                                        <strong className="bulk-import-warning">
                                            {question.warning}
                                        </strong>
                                    )}
                                </li>
                            ))}
                        </ul>
                    )}
                    <button
                        className="bulk-import-submit"
                        type="button"
                        onClick={handleTextImport}
                        disabled={!importedQuestions.questions.length}
                    >
                        {importedQuestions.questions.length} ta savolni qo'shish
                    </button>
                </div>
            )}
        </section>
    );
}

export default ImportTools;
