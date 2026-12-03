import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";

const isAllowedExamSection = (pathname, search) => {
    const mockExam = new URLSearchParams(search).get("mockExam") === "1";
    if (!mockExam) return false;
    return (
        pathname.startsWith("/listening/audio/") ||
        pathname.startsWith("/reading/") ||
        pathname.startsWith("/writingpage/")
    );
};

function MockUserRedirector() {
    const { user, loading } = useAuth();
    const location = useLocation();
    const navigate = useNavigate();

    useEffect(() => {
        if (loading || user?.role !== "mock_user") return;
        if (
            location.pathname === "/mock-exam" ||
            isAllowedExamSection(location.pathname, location.search)
        ) return;
        navigate("/mock-exam", { replace: true });
    }, [loading, location.pathname, location.search, navigate, user?.role]);

    return null;
}

export default MockUserRedirector;
