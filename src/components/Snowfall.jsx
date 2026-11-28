import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { Snow } from "../utils/snow";

function Snowfall() {
    const { pathname } = useLocation();
    const previousPathRef = useRef(null);

    useEffect(() => Snow.start(), []);

    useEffect(() => {
        const isTimedTest =
            pathname.startsWith("/reading/") ||
            pathname.startsWith("/listening/audio/");
        const isHome = pathname === "/";
        Snow.setIntensity(isTimedTest ? 0.15 : isHome ? 1 : 0.4);
        if (previousPathRef.current !== pathname) Snow.burst();
        previousPathRef.current = pathname;
        return () => Snow.setIntensity(0.4);
    }, [pathname]);

    return null;
}

export default Snowfall;
