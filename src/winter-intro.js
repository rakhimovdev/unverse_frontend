import { useEffect } from "react";
import { Snow } from "./utils/snow";

export function useWinterIntro(introRef, contentRef) {
    useEffect(() => {
        const intro = introRef.current;
        if (!intro) return undefined;

        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
        let frame = null;
        let latestScrollY = window.scrollY;

        const updateScene = () => {
            frame = null;
            const progress = Math.max(
                0,
                Math.min(1, latestScrollY / Math.max(1, intro.offsetHeight))
            );
            intro.style.setProperty("--winter-progress", progress.toFixed(3));
            intro.style.setProperty("--winter-content-y", `${progress * -94}px`);
            intro.style.setProperty("--winter-far-y", `${progress * 52}px`);
            intro.style.setProperty("--winter-near-y", `${progress * 122}px`);
            intro.style.setProperty("--winter-trees-y", `${progress * 176}px`);
            intro.style.setProperty("--winter-content-opacity", `${Math.max(0, 1 - progress * 1.7)}`);
            if (contentRef.current) {
                contentRef.current.classList.toggle("is-intro-revealed", progress > 0.12);
            }
            Snow.setIntensity(progress < 1 ? 1 : 0.4);
        };

        const onScroll = () => {
            latestScrollY = window.scrollY;
            if (frame == null) frame = window.requestAnimationFrame(updateScene);
        };

        if (reducedMotion.matches) {
            intro.style.setProperty("--winter-progress", "0");
            contentRef.current?.classList.add("is-intro-revealed");
            Snow.setIntensity(0.4);
            return () => Snow.setIntensity(0.4);
        }

        updateScene();
        window.addEventListener("scroll", onScroll, { passive: true });
        return () => {
            window.removeEventListener("scroll", onScroll);
            if (frame != null) window.cancelAnimationFrame(frame);
            Snow.setIntensity(0.4);
        };
    }, [introRef, contentRef]);
}
