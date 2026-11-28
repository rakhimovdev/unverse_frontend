import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

const MOTION_TARGETS =
    "nav.site-nav, main > *, main h1, main h2, main article, [class*='card'], [class*='modal__panel'], .auth-loader__card, .auth-shell, form";
const CARD_TARGETS = "[class*='card'], main article";

function PlatformAnimations() {
    const location = useLocation();
    const currentPathRef = useRef(location.pathname);
    currentPathRef.current = location.pathname;

    useEffect(() => {
        if (location.pathname === "/") {
            return undefined;
        }

        if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
            return undefined;
        }

        let sequence = 0;
        let observer;
        const revealFallbacks = new Map();
        const reveal = (element) => {
            element.classList.add("is-visible");
            observer?.unobserve(element);
            const timeout = revealFallbacks.get(element);
            if (timeout) {
                window.clearTimeout(timeout);
                revealFallbacks.delete(element);
            }
        };

        if ("IntersectionObserver" in window) {
            observer = new IntersectionObserver(
                (entries) => {
                    entries.forEach((entry) => {
                        if (!entry.isIntersecting) return;
                        reveal(entry.target);
                    });
                },
                { threshold: 0.06, rootMargin: "0px 0px -24px 0px" }
            );
        }

        const prepare = (element) => {
            if (
                !(element instanceof HTMLElement) ||
                element.closest(".home") ||
                element.matches(".site-nav, .auth-shell, .auth-card")
            ) {
                return;
            }

            if (!element.dataset.motionReady) {
                element.dataset.motionReady = "true";
                element.classList.add("platform-reveal");
                element.style.setProperty("--motion-delay", `${Math.min(sequence * 45, 315)}ms`);
                sequence += 1;
                if (element.matches(CARD_TARGETS)) {
                    element.classList.add("platform-card-motion");
                }
            }

            if (observer) {
                observer.observe(element);
                if (!revealFallbacks.has(element)) {
                    revealFallbacks.set(
                        element,
                        window.setTimeout(() => reveal(element), 1200)
                    );
                }
            } else {
                reveal(element);
            }
        };

        const prepareTree = (root) => {
            if (root instanceof HTMLElement && root.matches(MOTION_TARGETS)) prepare(root);
            root.querySelectorAll?.(MOTION_TARGETS).forEach(prepare);
        };

        prepareTree(document.body);

        const mutations = new MutationObserver((records) => {
            if (currentPathRef.current !== location.pathname) return;
            records.forEach((record) => {
                record.addedNodes.forEach((node) => {
                    if (node instanceof HTMLElement) prepareTree(node);
                });
            });
        });
        mutations.observe(document.body, { childList: true, subtree: true });

        return () => {
            mutations.disconnect();
            observer?.disconnect();
            revealFallbacks.forEach((timeout) => window.clearTimeout(timeout));
            revealFallbacks.clear();
        };
    }, [location.pathname, location.search]);

    useEffect(() => {
        const handleClick = (event) => {
            if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
            const target = event.target.closest(
                ".nav-btn, .btn, .submit-btn, button:not(.site-nav__link)"
            );
            if (!(target instanceof HTMLElement) || target.matches(":disabled")) return;

            const bounds = target.getBoundingClientRect();
            target.style.setProperty("--ripple-x", `${event.clientX - bounds.left}px`);
            target.style.setProperty("--ripple-y", `${event.clientY - bounds.top}px`);
            target.classList.add("platform-ripple-host");
            target.classList.remove("is-rippling");
            window.requestAnimationFrame(() => target.classList.add("is-rippling"));
            window.setTimeout(() => target.classList.remove("is-rippling"), 500);
        };

        document.addEventListener("click", handleClick);
        return () => document.removeEventListener("click", handleClick);
    }, []);

    return null;
}

export default PlatformAnimations;
