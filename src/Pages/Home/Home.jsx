import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
    ArrowDown,
    ArrowRight,
    ArrowUpRight,
    BookOpen,
    Check,
    Headphones,
    PencilLine,
    Play,
    Sparkles,
    Target,
    TrendingUp,
} from "lucide-react";
import { useWinterIntro } from "../../winter-intro";
import "./Home.css";

const skills = [
    {
        id: "reading",
        title: "Reading",
        tag: "Find your pace",
        description: "Timed passages, smart question navigation, and clear answer review.",
        icon: BookOpen,
        href: "/read",
        accent: "blue",
        metric: "60 min",
        detail: "3 focused parts",
    },
    {
        id: "listening",
        title: "Listening",
        tag: "Tune in",
        description: "Practice with realistic audio and sharpen your attention to detail.",
        icon: Headphones,
        href: "/audio",
        accent: "teal",
        metric: "4 parts",
        detail: "Listen with purpose",
    },
    {
        id: "writing",
        title: "Writing",
        tag: "Make your point",
        description: "Build stronger responses with guided structure and useful feedback.",
        icon: PencilLine,
        href: "/writingform",
        accent: "violet",
        metric: "2 tasks",
        detail: "Plan. Write. Improve.",
    },
];

const steps = [
    ["01", "Take a baseline", "See where you are today with a focused practice set."],
    ["02", "Train with intention", "Turn a broad goal into small, repeatable sessions."],
    ["03", "Review and repeat", "Use your results to decide what to work on next."],
];

function Home() {
    const [activeSkill, setActiveSkill] = useState("reading");
    const [showPracticeTip, setShowPracticeTip] = useState(false);
    const homeRef = useRef(null);
    const introRef = useRef(null);
    const homeContentRef = useRef(null);
    const selectedSkill = skills.find((skill) => skill.id === activeSkill) || skills[0];
    const SelectedIcon = selectedSkill.icon;

    useWinterIntro(introRef, homeContentRef);

    useEffect(() => {
        const home = homeRef.current;
        if (!home || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
            return undefined;
        }

        const items = home.querySelectorAll("[data-home-reveal]");
        if (!("IntersectionObserver" in window)) {
            items.forEach((item) => item.classList.add("is-visible"));
            return undefined;
        }

        const observer = new IntersectionObserver(
            (entries) => {
                entries.forEach((entry) => {
                    if (!entry.isIntersecting) return;
                    entry.target.classList.add("is-visible");
                    observer.unobserve(entry.target);
                });
            },
            { threshold: 0.1, rootMargin: "0px 0px -32px 0px" }
        );
        items.forEach((item) => observer.observe(item));
        return () => observer.disconnect();
    }, []);

    return (
        <main className="home" ref={homeRef}>
            <section
                className="winter-intro"
                ref={introRef}
                aria-label="BandUp winter practice season"
            >
                <div className="winter-intro__sky" aria-hidden="true" />
                <div className="winter-intro__stars" aria-hidden="true">
                    {Array.from({ length: 42 }, (_, index) => (
                        <i
                            key={index}
                            style={{
                                "--star-x": `${(index * 47 + 11) % 100}%`,
                                "--star-y": `${(index * 61 + 7) % 70}%`,
                                "--star-size": `${1 + (index % 3)}px`,
                                "--star-delay": `${-((index * 13) % 50) / 10}s`,
                            }}
                        />
                    ))}
                </div>
                <div className="winter-intro__moon" aria-hidden="true">
                    <span />
                </div>
                <div className="winter-intro__aurora winter-intro__aurora--one" aria-hidden="true" />
                <div className="winter-intro__aurora winter-intro__aurora--two" aria-hidden="true" />

                <svg
                    className="winter-intro__mountains winter-intro__mountains--far"
                    viewBox="0 0 1600 420"
                    preserveAspectRatio="xMidYMax slice"
                    aria-hidden="true"
                >
                    <path d="M0 290 150 178 252 239 420 80 546 223 688 126 816 250 1008 105 1124 220 1306 76 1450 206 1600 112V420H0Z" />
                    <path d="m420 80 52 58-43-13-34 25-35-9Zm588 25 48 56-46-19-34 22-31-8Zm298-29 54 62-49-18-36 24-33-10Z" />
                </svg>
                <svg
                    className="winter-intro__mountains winter-intro__mountains--near"
                    viewBox="0 0 1600 370"
                    preserveAspectRatio="xMidYMax slice"
                    aria-hidden="true"
                >
                    <path d="M0 208 136 143l137 95 160-136 142 122 174-109 174 115 147-113 143 122 155-111 132 89v153H0Z" />
                </svg>

                <div className="winter-intro__trees" aria-hidden="true">
                    {Array.from({ length: 25 }, (_, index) => (
                        <i key={index} />
                    ))}
                </div>
                <div className="winter-intro__ground" aria-hidden="true" />

                <div className="winter-intro__content">
                    <p className="winter-intro__eyebrow"><span /> THE SEASON TO GROW <span /></p>
                    <h1 id="winter-title">BandUp</h1>
                    <p className="winter-intro__subtitle">Winter practice season</p>
                    <a className="winter-intro__scroll" href="#home-hero">
                        <span>Scroll to begin</span>
                        <i aria-hidden="true" />
                    </a>
                </div>
            </section>

            <div className="home-content" ref={homeContentRef}>
            <section className="home-hero" id="home-hero" aria-labelledby="home-title">
                <div className="home-hero__orb home-hero__orb--one" aria-hidden="true" />
                <div className="home-hero__orb home-hero__orb--two" aria-hidden="true" />
                <div className="home-hero__copy" data-home-reveal>
                    <p className="home-kicker">
                        <Sparkles size={15} aria-hidden="true" />
                        Your IELTS practice, with purpose
                    </p>
                    <h1 id="home-title">
                        Your next band
                        <span> starts here.</span>
                    </h1>
                    <p className="home-hero__lead">
                        Build a steady routine, practise every skill, and make your next
                        step feel clear. Progress is made one focused session at a time.
                    </p>
                    <div className="home-hero__actions">
                        <Link className="home-button home-button--primary" to="/read">
                            Start practising <ArrowRight size={17} aria-hidden="true" />
                        </Link>
                        <Link className="home-button home-button--quiet" to="/sign_up">
                            Create free account <ArrowUpRight size={16} aria-hidden="true" />
                        </Link>
                    </div>
                    <div className="home-proof">
                        <span className="home-proof__avatars" aria-hidden="true">
                            <i>R</i><i>A</i><i>M</i>
                        </span>
                        <span><strong>One goal.</strong> A little progress every day.</span>
                    </div>
                </div>

                <div className="home-hero__visual" data-home-reveal>
                    <div className="home-orbit home-orbit--outer" aria-hidden="true" />
                    <div className="home-orbit home-orbit--inner" aria-hidden="true" />
                    <div className="home-score-card">
                        <div className="home-score-card__top">
                            <span className="home-score-card__icon"><Target size={18} /></span>
                            <span>YOUR PRACTICE SPACE</span>
                            <span className="home-live-dot" aria-label="Ready to begin" />
                        </div>
                        <div className="home-score-card__score">
                            <div>
                                <span className="home-score-card__label">Aim higher</span>
                                <strong>Band <em>9</em></strong>
                            </div>
                            <div className="home-score-ring" aria-label="Band 9 goal">
                                <svg viewBox="0 0 100 100" aria-hidden="true">
                                    <circle className="home-score-ring__track" cx="50" cy="50" r="43" />
                                    <circle className="home-score-ring__value" cx="50" cy="50" r="43" />
                                </svg>
                                <span><TrendingUp size={21} /></span>
                            </div>
                        </div>
                        <div className="home-score-card__rule" />
                        <div className="home-score-card__bottom">
                            <span><Check size={14} /> Your own pace</span>
                            <span>One session at a time</span>
                        </div>
                    </div>
                    <div className="home-float-note home-float-note--top">
                        <span className="home-float-note__icon"><BookOpen size={16} /></span>
                        <span><strong>Read</strong><small>Think clearly</small></span>
                    </div>
                    <div className="home-float-note home-float-note--bottom">
                        <span className="home-float-note__icon home-float-note__icon--mint"><Check size={17} /></span>
                        <span><strong>Keep going</strong><small>Small wins add up</small></span>
                    </div>
                    <span className="home-hero__spark home-hero__spark--a" aria-hidden="true">✳</span>
                    <span className="home-hero__spark home-hero__spark--b" aria-hidden="true">✦</span>
                </div>

                <a className="home-scroll-cue" href="#skills">
                    Explore your skills <ArrowDown size={14} aria-hidden="true" />
                </a>
            </section>

            <section className="home-skills home-section" id="skills" aria-labelledby="skills-title">
                <div className="home-section-heading" data-home-reveal>
                    <div>
                        <p className="home-kicker">Three skills. One stronger you.</p>
                        <h2 id="skills-title">Choose your next focus.</h2>
                    </div>
                    <p>Pick a skill to preview your practice, then jump right in.</p>
                </div>

                <div className="home-skill-layout">
                    <div className="home-skill-list" role="tablist" aria-label="IELTS skills">
                        {skills.map((skill) => {
                            const Icon = skill.icon;
                            const isActive = activeSkill === skill.id;
                            return (
                                <button
                                    className={`home-skill-option ${isActive ? "is-active" : ""}`}
                                    id={`skill-tab-${skill.id}`}
                                    key={skill.id}
                                    type="button"
                                    role="tab"
                                    aria-selected={isActive}
                                    aria-controls="skill-preview"
                                    onClick={() => setActiveSkill(skill.id)}
                                >
                                    <span className={`home-skill-option__icon home-skill-option__icon--${skill.accent}`}>
                                        <Icon size={20} aria-hidden="true" />
                                    </span>
                                    <span className="home-skill-option__copy">
                                        <strong>{skill.title}</strong>
                                        <small>{skill.tag}</small>
                                    </span>
                                    <ArrowRight className="home-skill-option__arrow" size={18} aria-hidden="true" />
                                </button>
                            );
                        })}
                        <Link className="home-all-skills" to="/results-center">
                            Explore your results <ArrowUpRight size={15} aria-hidden="true" />
                        </Link>
                    </div>

                    <div
                        className={`home-skill-preview home-skill-preview--${selectedSkill.accent}`}
                        id="skill-preview"
                        role="tabpanel"
                        aria-labelledby={`skill-tab-${selectedSkill.id}`}
                        key={selectedSkill.id}
                    >
                        <div className="home-skill-preview__top">
                            <span className="home-preview-tag"><span /> READY WHEN YOU ARE</span>
                            <span className="home-preview-index">0{skills.indexOf(selectedSkill) + 1} / 03</span>
                        </div>
                        <div className="home-skill-preview__body">
                            <span className="home-skill-preview__icon"><SelectedIcon size={25} aria-hidden="true" /></span>
                            <p className="home-kicker">{selectedSkill.tag}</p>
                            <h3>{selectedSkill.title}, made clearer.</h3>
                            <p>{selectedSkill.description}</p>
                        </div>
                        <div className="home-skill-preview__footer">
                            <div>
                                <strong>{selectedSkill.metric}</strong>
                                <span>{selectedSkill.detail}</span>
                            </div>
                            <Link className="home-button home-button--light" to={selectedSkill.href}>
                                Open {selectedSkill.title} <ArrowRight size={16} aria-hidden="true" />
                            </Link>
                        </div>
                        <div className="home-preview-decoration" aria-hidden="true">
                            <SelectedIcon size={180} strokeWidth={0.65} />
                        </div>
                    </div>
                </div>
            </section>

            <section className="home-method home-section" aria-labelledby="method-title">
                <div className="home-method__intro" data-home-reveal>
                    <p className="home-kicker">A routine that works</p>
                    <h2 id="method-title">Progress is a practice.</h2>
                    <p>
                        No pressure to do everything at once. BandUp helps you show up,
                        focus on one thing, and learn from each attempt.
                    </p>
                    <button
                        className="home-tip-trigger"
                        type="button"
                        aria-expanded={showPracticeTip}
                        onClick={() => setShowPracticeTip((show) => !show)}
                    >
                        <Play size={14} fill="currentColor" aria-hidden="true" />
                        {showPracticeTip ? "Hide practice tip" : "Get a practice tip"}
                    </button>
                    {showPracticeTip ? (
                        <p className="home-practice-tip" role="status">
                            Try one short session today. Review one thing you learned, then
                            decide your next step.
                        </p>
                    ) : null}
                </div>
                <div className="home-steps">
                    {steps.map(([number, title, description], index) => (
                        <article
                            className="home-step"
                            key={number}
                            data-home-reveal
                            style={{ "--home-step-delay": `${index * 100}ms` }}
                        >
                            <span className="home-step__number">{number}</span>
                            <span className="home-step__connector" aria-hidden="true" />
                            <h3>{title}</h3>
                            <p>{description}</p>
                        </article>
                    ))}
                </div>
            </section>

            <section className="home-cta" data-home-reveal>
                <div className="home-cta__glow" aria-hidden="true" />
                <div className="home-cta__copy">
                    <span className="home-cta__eyebrow"><Sparkles size={15} /> START WHERE YOU ARE</span>
                    <h2>Your next step can start today.</h2>
                    <p>Choose a practice set and give yourself room to improve.</p>
                </div>
                <div className="home-cta__actions">
                    <Link className="home-button home-button--white" to="/read">
                        Start a reading test <ArrowRight size={17} />
                    </Link>
                    <Link className="home-cta__login" to="/sign_in">Already have an account? Sign in</Link>
                </div>
            </section>

            <footer className="home-footer">
                <div className="home-footer__brand">
                    <span className="home-footer__mark">B</span>
                    <span><strong>BandUp</strong><small>Practice. Improve. Achieve.</small></span>
                </div>
                <nav className="home-footer__links" aria-label="Footer navigation">
                    <Link to="/read">Reading</Link>
                    <Link to="/audio">Listening</Link>
                    <Link to="/writingform">Writing</Link>
                    <Link to="/sign_up">Join BandUp</Link>
                </nav>
                <span className="home-footer__copyright">Build confidence, one session at a time.</span>
            </footer>
            </div>
        </main>
    );
}

export default Home;
