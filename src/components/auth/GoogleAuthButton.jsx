import React, { useEffect, useState } from "react";
import { GoogleLogin } from "@react-oauth/google";

function GoogleAuthButton({ onSuccess, onError }) {
    const [buttonWidth, setButtonWidth] = useState(() =>
        Math.min(400, Math.max(200, window.innerWidth - 48))
    );

    useEffect(() => {
        const updateButtonWidth = () => {
            setButtonWidth(Math.min(400, Math.max(200, window.innerWidth - 48)));
        };

        window.addEventListener("resize", updateButtonWidth);
        return () => window.removeEventListener("resize", updateButtonWidth);
    }, []);

    if (!process.env.REACT_APP_GOOGLE_CLIENT_ID) {
        return (
            <div className="auth-helper-text">
                Google sign-in is disabled until `REACT_APP_GOOGLE_CLIENT_ID` is configured.
            </div>
        );
    }

    return (
        <div className="auth-google">
            <GoogleLogin
                onSuccess={(credentialResponse) => onSuccess?.(credentialResponse?.credential || "")}
                onError={() => onError?.()}
                text="continue_with"
                shape="pill"
                theme="outline"
                size="large"
                width={buttonWidth}
            />
        </div>
    );
}

export default GoogleAuthButton;
