import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import Navbar from "./Navbar";
import { useAuth } from "../../context/AuthContext";

const mockNavigate = jest.fn();

jest.mock("react-router-dom", () => {
    const ReactModule = require("react");
    return {
        Link: ({ children, to, ...props }) =>
            ReactModule.createElement("a", { href: to, ...props }, children),
        useLocation: () => ({ pathname: "/mock-exam" }),
        useNavigate: () => mockNavigate
    };
}, { virtual: true });

jest.mock("../../context/AuthContext", () => ({
    useAuth: jest.fn()
}));

jest.mock("../../context/ThemeContext", () => ({
    useTheme: () => ({ isDark: false, toggleTheme: jest.fn() })
}));

jest.mock("../../utils/subscription", () => ({
    getPlanSummary: () => ({ isPro: false, detail: "Free" })
}));

jest.mock("../../utils/snow", () => ({
    getSnowEnabled: () => false,
    setSnowEnabled: jest.fn()
}));

test("mock users can log out from the shared navigation", () => {
    const logout = jest.fn();
    mockNavigate.mockClear();
    useAuth.mockReturnValue({
        token: "mock-token",
        user: { role: "mock_user", fullname: "Mock Candidate" },
        logout
    });

    render(<Navbar />);

    fireEvent.click(screen.getByRole("button", { name: "Log out" }));

    expect(logout).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith("/", { replace: true });
});
