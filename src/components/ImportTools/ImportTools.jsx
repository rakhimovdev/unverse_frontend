import React, { useCallback, useEffect, useRef, useState } from "react";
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

function ImportTools({ module, onTextImport, onFileImport, onRetryReady }) {
    const [showBulkImport, setShowBulkImport] = useState(false);
    const [bulkQuestionText, setBulkQuestionText] = useState("");
    const [bulkAnswerText, setBulkAnswerText] = useState("");
    const [isAiImporting, setIsAiImporting] = useState(false);
    const [aiImportError, setAiImportError] = useState("");
    const [diagnostics, setDiagnostics] = useState(null);
    const [diagnosticsCopied, setDiagnosticsCopied] = useState(false);
    const aiFileInputRef = useRef(null);
    const lastAiFileRef = useRef(null);

    const importedQuestions = parseQuestionText(bulkQuestionText);
    const importedAnswers = parseAnswerKey(bulkAnswerText);

    const handleTextImport = () => {
        onTextImport(importedQuestions, importedAnswers);
        setBulkQuestionText("");
        setBulkAnswerText("");
        setShowBulkImport(false);
    };

    const processAiFile = useCallback(async (file) => {
        if (!file) return;

        setAiImportError("");
        setDiagnostics(null);
        setDiagnosticsCopied(false);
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
                { timeout: 240000 }
            );
            setDiagnostics(response.data?.diagnostics || null);
            const warnings = Array.isArray(response.data?.warnings)
                ? response.data.warnings
                : [];
            await onFileImport(response.data, warnings);
        } catch (error) {
            setAiImportError(getErrorMessage(error));
        } finally {
            setIsAiImporting(false);
        }
    }, [module, onFileImport]);

    const handleAiFileImport = async (event) => {
        const file = event.target.files?.[0];
        if (!file) return;
        lastAiFileRef.current = file;
        await processAiFile(file);
        event.target.value = "";
    };

    const retryAiImport = useCallback(() => {
        if (isAiImporting) return;
        if (lastAiFileRef.current) {
            return processAiFile(lastAiFileRef.current);
        }
        aiFileInputRef.current?.click();
    }, [isAiImporting, processAiFile]);

    useEffect(() => {
        if (!onRetryReady) return undefined;
        onRetryReady(retryAiImport);
        return () => onRetryReady(null);
    }, [onRetryReady, retryAiImport]);

    const handleCopyDiagnostics = async () => {
        if (!diagnostics) return;
        const diagnosticsJson = JSON.stringify(diagnostics, null, 2);
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(diagnosticsJson);
            } else {
                const textarea = document.createElement("textarea");
                textarea.value = diagnosticsJson;
                textarea.setAttribute("readonly", "");
                textarea.style.position = "fixed";
                textarea.style.opacity = "0";
                document.body.appendChild(textarea);
                textarea.select();
                const copied = document.execCommand("copy");
                document.body.removeChild(textarea);
                if (!copied) throw new Error("Clipboard copy failed.");
            }
            setDiagnosticsCopied(true);
        } catch (_error) {
            setAiImportError("Debug ma'lumotlarini nusxalab bo'lmadi.");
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
                    Fayl AI orqali tahlil qilinmoqda. Bu 4 daqiqagacha vaqt olishi mumkin.
                </p>
            )}
            {aiImportError && (
                <p className="ai-import-error" role="alert">
                    {aiImportError}
                </p>
            )}
            {diagnostics && (
                <details className="ai-import-debug">
                    <summary>Debug</summary>
                    <button
                        className="ai-import-debug-copy"
                        type="button"
                        onClick={handleCopyDiagnostics}
                    >
                        {diagnosticsCopied ? "Nusxalandi" : "Copy JSON"}
                    </button>
                    <pre>{JSON.stringify(diagnostics, null, 2)}</pre>
                </details>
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
