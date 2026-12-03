import React, { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { FiMoon, FiSun } from "react-icons/fi";
import { Menu, Snowflake, X } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import { getStoredRole, getStoredToken } from "../../utils/authStorage";
import { isAuthExperiencePath, resolveDashboardPath } from "../../utils/authRoutes";
import { getPlanSummary } from "../../utils/subscription";
import { getSnowEnabled, setSnowEnabled } from "../../utils/snow";
import "./Navbar.css";

const Navbar = () => {
    const { token: authToken, user, logout } = useAuth();
    const { isDark, toggleTheme } = useTheme();
    const location = useLocation();
    const navigate = useNavigate();
    const [isScrolled, setIsScrolled] = useState(false);
    const [snowEnabled, setSnowEnabledState] = useState(getSnowEnabled);
    const [menuOpen, setMenuOpen] = useState(false);
    const token = authToken || getStoredToken();
    const role = user?.role || getStoredRole();
    const isLoggedIn = !!token;
    const accountHref = resolveDashboardPath(role);
    const accountLabel = role === "admin" ? "Admin" : "Account";
    const planSummary = getPlanSummary(user);
    const displayName =
        user?.fullname || user?.username || user?.email || accountLabel;
    const initials = String(displayName)
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0] || "")
        .join("")
        .toUpperCase();

    useEffect(() => {
        let frame = null;
        const updateScrollState = () => {
            if (frame != null) return;
            frame = window.requestAnimationFrame(() => {
                setIsScrolled(window.scrollY > 24);
                frame = null;
            });
        };
        updateScrollState();
        window.addEventListener("scroll", updateScrollState, { passive: true });
        return () => {
            window.removeEventListener("scroll", updateScrollState);
            if (frame != null) window.cancelAnimationFrame(frame);
        };
    }, []);

    useEffect(() => {
        const syncSnowPreference = (event) =>
            setSnowEnabledState(Boolean(event.detail?.enabled));
        window.addEventListener("bandup-snow-toggle", syncSnowPreference);
        return () => window.removeEventListener("bandup-snow-toggle", syncSnowPreference);
    }, []);

    const handleLogout = () => {
        logout();
        window.location.href = "/";
    };

    const handleMockLogout = () => {
        logout();
        navigate("/", { replace: true });
    };

    if (isAuthExperiencePath(location.pathname)) {
        return null;
    }
    if (role === "mock_user") {
        return (
            <nav className="site-nav" aria-label="Mock exam navigation">
                <div className="site-nav__inner">
                    <Link className="brand" to="/mock-exam">
                        <span className="brand-mark">
                            <img
                                src={`${process.env.PUBLIC_URL}/bandup-icon.svg`}
                                alt=""
                            />
                        </span>
                        <div className="brand-text">
                            <span>
                                Band<span className="brand-text__accent">Up</span>
                            </span>
                            <span>IELTS Mock Exam</span>
                        </div>
                    </Link>
                    <div className="site-nav__actions">
                        <button
                            type="button"
                            className="nav-btn nav-btn--ghost"
                            onClick={handleMockLogout}
                        >
                            Log out
                        </button>
                    </div>
                </div>
            </nav>
        );
    }

    return (
        <nav
            className={`site-nav ${
                location.pathname === "/" ? "site-nav--home" : ""
            } ${isScrolled ? "site-nav--scrolled" : ""} ${
                menuOpen ? "site-nav--menu-open" : ""
            }`}
        >
            <div className="site-nav__inner">
                <Link className="brand" to="/">
                    <span className="brand-mark">
                        <img
                            src={`${process.env.PUBLIC_URL}/bandup-icon.svg`}
                            alt="BandUp icon"
                        />
                    </span>
                    <div className="brand-text">
                        <span>
                            Band<span className="brand-text__accent">Up</span>
                        </span>
                        <span>Practice. Improve. Achieve.</span>
                    </div>
                </Link>

                <button
                    type="button"
                    className="site-nav__toggle"
                    onClick={() => setMenuOpen((open) => !open)}
                    aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
                    aria-expanded={menuOpen}
                    aria-controls="site-navigation"
                >
                    {menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
                </button>

                <ul className="site-nav__links" id="site-navigation">
                    <li>
                        <Link
                            className={`site-nav__link ${location.pathname === "/" ? "site-nav__link--active" : ""}`}
                            to="/"
                        >Home</Link>
                    </li>
                    <li>
                        <Link
                            className={`site-nav__link ${location.pathname === "/read" || location.pathname.startsWith("/reading/") ? "site-nav__link--active" : ""}`}
                            to="/read"
                        >Reading</Link>
                    </li>
                    <li>
                        <Link
                            className={`site-nav__link ${location.pathname === "/audio" || location.pathname.startsWith("/listening/") ? "site-nav__link--active" : ""}`}
                            to="/audio"
                        >Listening</Link>
                    </li>
                    <li>
                        <Link
                            className={`site-nav__link ${location.pathname === "/writingform" || location.pathname.startsWith("/writingpage/") ? "site-nav__link--active" : ""}`}
                            to="/writingform"
                        >Writing</Link>
                    </li>
                    <li>
                        <button
                            className="site-nav__link site-nav__link--button"
                            onClick={() => alert("About Us page coming soon!")}
                        >
                            About Us
                        </button>
                    </li>
                </ul>

                <div className="site-nav__actions">
                    <button
                        type="button"
                        className="nav-btn nav-btn--ghost nav-btn--icon nav-btn--snow"
                        onClick={() => setSnowEnabled(!snowEnabled)}
                        aria-label={snowEnabled ? "Turn snowfall off" : "Turn snowfall on"}
                        aria-pressed={snowEnabled}
                        title={snowEnabled ? "Turn snowfall off" : "Turn snowfall on"}
                    >
                        <Snowflake aria-hidden="true" />
                    </button>
                    <button
                        type="button"
                        className="nav-btn nav-btn--ghost nav-btn--icon"
                        onClick={toggleTheme}
                        aria-label={isDark ? "Light mode yoqish" : "Dark mode yoqish"}
                    >
                        {isDark ? <FiSun aria-hidden="true" /> : <FiMoon aria-hidden="true" />}
                        <span>{isDark ? "Light" : "Dark"}</span>
                    </button>

                    {!isLoggedIn ? (
                        role !== "teacher" && (
                            <>
                                <Link className="nav-btn nav-btn--ghost" to="/sign_in">
                                    Sign In
                                </Link>
                                <Link className="nav-btn nav-btn--primary" to="/sign_up">
                                    Sign Up
                                </Link>
                                <Link className="nav-btn nav-btn--ghost" to="/admin_login">
                                    Admin Login
                                </Link>
                            </>
                        )
                    ) : (
                        <div className="site-nav__actions-group">
                            <Link
                                className="site-nav__profile site-nav__profile-link"
                                to={accountHref}
                                aria-label={`${accountLabel} sahifasiga o'tish`}
                            >
                                <div className="site-nav__avatar">
                                    {user?.avatar ? (
                                        <img src={user.avatar} alt={displayName} />
                                    ) : (
                                        <span>{initials || "U"}</span>
                                    )}
                                </div>
                                <div className="site-nav__profile-copy">
                                    <strong>{displayName}</strong>
                                    <span
                                        className={`site-nav__plan ${
                                            planSummary.isPro ? "is-pro" : ""
                                        }`}
                                    >
                                        {planSummary.detail}
                                    </span>
                                </div>
                            </Link>

                            {!planSummary.isPro && role !== "admin" && role !== "teacher" && (
                                <Link className="nav-btn nav-btn--primary" to="/upgrade">
                                    Upgrade
                                </Link>
                            )}

                            <button className="nav-btn nav-btn--ghost" onClick={handleLogout}>
                                Logout
                            </button>

                            {role === "teacher" && (
                                <>
                                    <Link className="nav-btn nav-btn--ghost" to="/selectt">
                                        Add Test
                                    </Link>
                                    <Link className="nav-btn nav-btn--primary" to="/students">
                                        Your Students
                                    </Link>
                                </>
                            )}

                            {role !== "teacher" && role !== "admin" && (
                                <Link className="nav-btn nav-btn--ghost" to="/results-center">
                                    Past Results
                                </Link>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </nav>
    );
};

export default Navbar;
