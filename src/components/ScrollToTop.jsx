import { useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";

function ScrollToTop() {
    const { pathname, search, hash } = useLocation();

    useLayoutEffect(() => {
        if (hash) {
            const targetId = decodeURIComponent(hash.slice(1));
            const target = document.getElementById(targetId);
            if (target) {
                target.scrollIntoView({ behavior: "smooth", block: "start" });
                return;
            }
        }

        window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }, [pathname, search, hash]);

    return null;
}

export default ScrollToTop;
