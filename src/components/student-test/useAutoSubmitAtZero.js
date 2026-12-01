import { useEffect, useRef } from "react";

function useAutoSubmitAtZero(secondsLeft, enabled, onExpire) {
    const expiredRef = useRef(false);

    useEffect(() => {
        if (secondsLeft > 0) {
            expiredRef.current = false;
            return;
        }
        if (enabled && !expiredRef.current) {
            expiredRef.current = true;
            onExpire();
        }
    }, [secondsLeft, enabled, onExpire]);
}

export default useAutoSubmitAtZero;
