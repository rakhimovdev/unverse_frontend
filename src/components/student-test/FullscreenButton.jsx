import { useCallback, useEffect, useState } from "react";
import { FiMaximize, FiMinimize } from "react-icons/fi";

export const useFullscreen = (targetRef, onError) => {
    const [isFullscreen, setIsFullscreen] = useState(false);

    useEffect(() => {
        const handleFullscreenChange = () => {
            setIsFullscreen(document.fullscreenElement === targetRef.current);
        };
        document.addEventListener("fullscreenchange", handleFullscreenChange);
        return () =>
            document.removeEventListener("fullscreenchange", handleFullscreenChange);
    }, [targetRef]);

    const toggleFullscreen = useCallback(async () => {
        const target = targetRef.current;
        if (!target) return;
        onError?.("");
        try {
            if (document.fullscreenElement) {
                await document.exitFullscreen();
            } else if (target.requestFullscreen) {
                await target.requestFullscreen();
            } else {
                onError?.("Fullscreen is not supported by this browser.");
            }
        } catch (error) {
            onError?.(error.message || "Could not change fullscreen mode.");
        }
    }, [onError, targetRef]);

    return { isFullscreen, toggleFullscreen };
};

function FullscreenButton({ targetRef, className = "test-icon-button", variant = "icon", onError }) {
    const { isFullscreen, toggleFullscreen } = useFullscreen(targetRef, onError);

    return (
        <button
            type="button"
            className={className}
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            title={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
        >
            {variant === "text" ? (
                isFullscreen ? "Exit full screen" : "Full screen"
            ) : isFullscreen ? (
                <FiMinimize />
            ) : (
                <FiMaximize />
            )}
        </button>
    );
}

export default FullscreenButton;
