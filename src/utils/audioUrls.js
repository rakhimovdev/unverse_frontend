import { API_URL, getBackendAssetURL } from "../config";

const isAbsoluteUrl = (value) => /^[a-z][a-z\d+.-]*:/i.test(value) || value.startsWith("//");

const isUploadUrl = (value) => {
    try {
        return new URL(value, "http://bandup.invalid").pathname.startsWith("/uploads/");
    } catch {
        return false;
    }
};

const listeningAudioRoute = (testId, partIndex) =>
    `${API_URL.replace(/\/+$/, "")}/testl/audio/${encodeURIComponent(testId)}?part=${partIndex}`;

export const resolveListeningAudioURL = ({
    audioUrl,
    audioPath,
    testId,
    partIndex = 0
}) => {
    if (testId && (audioPath || isUploadUrl(audioUrl || ""))) {
        return listeningAudioRoute(testId, partIndex);
    }

    if (audioUrl && isAbsoluteUrl(audioUrl)) return audioUrl;
    if (audioUrl) return getBackendAssetURL(audioUrl);
    if (testId) return listeningAudioRoute(testId, partIndex);
    return "";
};
