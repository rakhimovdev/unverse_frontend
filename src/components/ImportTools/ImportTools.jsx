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

function ImportTools({ module, onTextImport, onFileImport }) {
    const [showBulkImport, setShowBulkImport] = useState(false);
    const [bulkQuestionText, setBulkQuestionText] = useState("");
    const [bulkAnswerText, setBulkAnswerText] = useState("");
    const [isAiImporting, setIsAiImporting] = useState(false);
    const [aiImportError, setAiImportError] = useState("");
    const aiFileInputRef = useRef(null);

    const importedQuestions = parseQuestionText(bulkQuestionText);
    const importedAnswers = parseAnswerKey(bulkAnswerText);

    const handleTextImport = () => {
        onTextImport(importedQuestions, importedAnswers);
        setBulkQuestionText("");
        setBulkAnswerText("");
        setShowBulkImport(false);
    };

    const handleAiFileImport = async (event) => {
        const file = event.target.files?.[0];
        if (!file) return;

        setAiImportError("");
        const extension = file.name.split(".").pop()?.toLowerCase();
        if (
            ![
                "docx",
                "pdf",
                "png",
                "jpg",
                "jpeg",
                "html",
                "htm",
                "txt",
                "md",
            ].includes(extension)
        ) {
            setAiImportError(
                "Faqat .docx, .pdf, .png, .jpg, .html, .htm, .txt yoki .md fayl yuklang."
            );
            event.target.value = "";
            return;
        }

        setIsAiImporting(true);
        try {
            const formData = new FormData();
            formData.append("file", file);
            formData.append("module", module);
            const response = await axios.post(
                "/admin/tests/import-file",
                formData,
                { timeout: 60000 }
            );
            const warnings = Array.isArray(response.data?.warnings)
                ? response.data.warnings
                : [];
            await onFileImport(response.data, warnings);
        } catch (error) {
            setAiImportError(getErrorMessage(error));
        } finally {
            setIsAiImporting(false);
            event.target.value = "";
        }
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
                    disabled={isAiImporting}
                    onClick={() => aiFileInputRef.current?.click()}
                >
                    {isAiImporting ? "AI import qilmoqda..." : "Faylni yuklash (AI)"}
                </button>
                <input
                    ref={aiFileInputRef}
                    className="ai-import-file-input"
                    type="file"
                    accept=".docx,.pdf,.png,.jpg,.jpeg,.html,.htm,.txt,.md"
                    onChange={handleAiFileImport}
                />
            </div>
            {isAiImporting && (
                <p className="ai-import-status" role="status">
                    Fayl AI orqali tahlil qilinmoqda. Bu 60 soniyagacha vaqt olishi mumkin.
                </p>
            )}
            {aiImportError && (
                <p className="ai-import-error" role="alert">
                    {aiImportError}
                </p>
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
