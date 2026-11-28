const STORAGE_KEY = "bandup-snow-enabled";
const TOGGLE_EVENT = "bandup-snow-toggle";
const MAX_DPR = 1.5;

const LAYERS = [
    { name: "far", count: 130, size: [3, 6], speed: [0.5, 1.1], opacity: [0.35, 0.75], crystal: 0, wind: 0.6 },
    { name: "mid", count: 70, size: [8, 14], speed: [1.2, 2.1], opacity: [0.55, 0.9], crystal: 0.35, wind: 1 },
    { name: "near", count: 22, size: [28, 60], speed: [2.6, 4.2], opacity: [0.18, 0.4], crystal: 0.25, wind: 1.6 },
];

const randomBetween = (min, max) => min + Math.random() * (max - min);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

let canvas = null;
let context = null;
let animationFrame = null;
let flakes = [];
let burstFlakes = [];
let spriteSets = null;
let width = 0;
let height = 0;
let pixelRatio = 1;
let intensity = 1;
let enabled = true;
let reducedMotion = false;
let isHidden = document.visibilityState === "hidden";
let isFullscreen = false;
let manuallyPaused = false;
let wind = 0;
let targetWind = 0;
let elapsed = 0;
let lastFrameTime = 0;
let resizeTimeout = null;
let mediaQuery = null;

const getLayerCount = (layer) => {
    const mobileScale = window.matchMedia("(max-width: 767px)").matches ? 0.4 : 1;
    return Math.round(layer.count * mobileScale * intensity);
};

const createSoftSprite = (rgb) => {
    const sprite = document.createElement("canvas");
    sprite.width = 64;
    sprite.height = 64;
    const spriteContext = sprite.getContext("2d");
    if (!spriteContext) return sprite;

    const radius = sprite.width / 2;
    const gradient = spriteContext.createRadialGradient(radius, radius, 0, radius, radius, radius);
    gradient.addColorStop(0, `rgba(${rgb},1)`);
    gradient.addColorStop(0.35, `rgba(${rgb},0.75)`);
    gradient.addColorStop(1, `rgba(${rgb},0)`);
    spriteContext.fillStyle = gradient;
    spriteContext.fillRect(0, 0, sprite.width, sprite.height);
    return sprite;
};

const createCrystalSprite = (rgb, seed) => {
    const sprite = document.createElement("canvas");
    sprite.width = 96;
    sprite.height = 96;
    const spriteContext = sprite.getContext("2d");
    if (!spriteContext) return sprite;

    const radius = sprite.width / 2;
    spriteContext.translate(radius, radius);
    spriteContext.strokeStyle = `rgba(${rgb},0.95)`;
    spriteContext.lineCap = "round";
    spriteContext.shadowColor = `rgba(${rgb},0.9)`;
    spriteContext.shadowBlur = 6;

    const branchLength = 0.3 + seed * 0.25;
    const length = radius * 0.8;
    for (let arm = 0; arm < 6; arm += 1) {
        spriteContext.save();
        spriteContext.rotate((arm * Math.PI) / 3);
        spriteContext.lineWidth = 3;
        spriteContext.beginPath();
        spriteContext.moveTo(0, 0);
        spriteContext.lineTo(length, 0);
        spriteContext.stroke();
        spriteContext.lineWidth = 2;

        [0.45, 0.72].forEach((point) => {
            const x = length * point;
            const branch = length * branchLength * (1.1 - point * 0.5);
            spriteContext.beginPath();
            spriteContext.moveTo(x, 0);
            spriteContext.lineTo(x + branch * 0.7, branch);
            spriteContext.moveTo(x, 0);
            spriteContext.lineTo(x + branch * 0.7, -branch);
            spriteContext.stroke();
        });
        spriteContext.restore();
    }

    spriteContext.fillStyle = `rgba(${rgb},0.9)`;
    spriteContext.beginPath();
    spriteContext.arc(0, 0, 4, 0, Math.PI * 2);
    spriteContext.fill();
    return sprite;
};

const createSpriteSets = () => ({
    dark: {
        soft: createSoftSprite("235,245,255"),
        crystals: [0, 0.5, 1].map((seed) => createCrystalSprite("235,245,255", seed)),
    },
    light: {
        soft: createSoftSprite("120,165,225"),
        crystals: [0, 0.5, 1].map((seed) => createCrystalSprite("120,165,225", seed)),
    },
});

const createFlake = (layer, anywhere = false) => ({
    layer,
    x: randomBetween(-50, width + 50),
    y: anywhere ? randomBetween(0, height) : randomBetween(-80, -10),
    size: randomBetween(...layer.size),
    speed: randomBetween(...layer.speed),
    opacity: randomBetween(...layer.opacity),
    phase: randomBetween(0, Math.PI * 2),
    frequency: randomBetween(0.5, 1.6),
    sway: randomBetween(0.3, 1),
    crystal: Math.random() < layer.crystal ? Math.floor(Math.random() * 3) : -1,
    rotation: randomBetween(0, Math.PI * 2),
    rotationSpeed: randomBetween(-0.02, 0.02),
});

const syncFlakes = () => {
    LAYERS.forEach((layer) => {
        const layerFlakes = flakes.filter((flake) => flake.layer === layer);
        const targetCount = getLayerCount(layer);
        if (layerFlakes.length > targetCount) {
            for (let index = flakes.length - 1; index >= 0 && layerFlakes.length > targetCount; index -= 1) {
                if (flakes[index].layer === layer) {
                    flakes.splice(index, 1);
                    layerFlakes.pop();
                }
            }
        } else {
            while (layerFlakes.length < targetCount) {
                const flake = createFlake(layer, true);
                flakes.push(flake);
                layerFlakes.push(flake);
            }
        }
    });
};

const resizeCanvas = () => {
    if (!canvas || !context) return;
    width = window.innerWidth;
    height = window.innerHeight;
    pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    syncFlakes();
};

const stopFrame = () => {
    if (animationFrame == null) return;
    window.cancelAnimationFrame(animationFrame);
    animationFrame = null;
};

const scheduleFrame = () => {
    if (
        animationFrame == null &&
        canvas &&
        enabled &&
        !reducedMotion &&
        !isHidden &&
        !isFullscreen &&
        !manuallyPaused
    ) {
        animationFrame = window.requestAnimationFrame(drawFrame);
    }
};

const applyVisibility = () => {
    if (!canvas) return;
    const shouldShow = enabled && !reducedMotion && !isFullscreen && !manuallyPaused;
    canvas.style.visibility = shouldShow ? "visible" : "hidden";

    if (shouldShow && !isHidden) {
        lastFrameTime = 0;
        scheduleFrame();
    } else {
        stopFrame();
        lastFrameTime = 0;
        if (context) context.clearRect(0, 0, width, height);
    }
};

function drawFrame(time) {
    animationFrame = null;
    if (!context || !canvas || !enabled || reducedMotion || isHidden || isFullscreen || manuallyPaused) {
        return;
    }

    const delta = lastFrameTime ? Math.min((time - lastFrameTime) / 16.67, 3) : 1;
    lastFrameTime = time;
    elapsed += 0.016 * delta;
    wind += (targetWind - wind) * 0.035;
    const gust = Math.sin(elapsed * 0.35) * 0.7 + Math.sin(elapsed * 0.9 + 2) * 0.3;
    const totalWind = gust + wind;
    const isLight = document.documentElement.dataset.theme === "light";
    const sprites = spriteSets[isLight ? "light" : "dark"];

    context.clearRect(0, 0, width, height);
    const drawFlake = (flake) => {
        flake.phase += flake.frequency * 0.016 * delta;
        flake.y += flake.speed * delta;
        flake.x += (
            Math.sin(flake.phase) * flake.sway +
            totalWind * flake.layer.wind
        ) * delta;
        flake.rotation += flake.rotationSpeed * delta;

        if (flake.y > height + 60 || flake.x < -80 || flake.x > width + 80) {
            Object.assign(flake, createFlake(flake.layer));
            if (Math.abs(totalWind) > 0.5) flake.x = randomBetween(-width * 0.2, width * 1.2);
        }

        context.globalAlpha = flake.opacity;
        if (flake.crystal >= 0) {
            context.save();
            context.translate(flake.x, flake.y);
            context.rotate(flake.rotation);
            context.drawImage(
                sprites.crystals[flake.crystal],
                -flake.size / 2,
                -flake.size / 2,
                flake.size,
                flake.size
            );
            context.restore();
        } else {
            context.drawImage(
                sprites.soft,
                flake.x - flake.size / 2,
                flake.y - flake.size / 2,
                flake.size,
                flake.size
            );
        }
    };

    flakes.forEach(drawFlake);
    burstFlakes = burstFlakes.filter((flake) => {
        flake.life -= (delta * 16.67) / 1000;
        flake.y += flake.speed * delta;
        flake.x += (Math.sin((flake.phase += delta * 0.04)) * flake.sway + totalWind * 18) * delta;
        if (flake.life <= 0) return false;
        context.globalAlpha = flake.opacity * Math.min(flake.life, 1);
        context.drawImage(
            sprites.soft,
            flake.x - flake.size / 2,
            flake.y - flake.size / 2,
            flake.size,
            flake.size
        );
        return true;
    });
    context.globalAlpha = 1;
    scheduleFrame();
}

const onResize = () => {
    window.clearTimeout(resizeTimeout);
    resizeTimeout = window.setTimeout(() => {
        resizeCanvas();
        scheduleFrame();
    }, 200);
};

const onVisibilityChange = () => {
    isHidden = document.visibilityState === "hidden";
    applyVisibility();
};

const onFullscreenChange = () => {
    isFullscreen = Boolean(document.fullscreenElement);
    applyVisibility();
};

const onPointerMove = (event) => {
    if (width <= 0) return;
    targetWind = clamp((event.clientX / width - 0.5) * 1.2, -1, 1);
};

const onPointerLeave = () => {
    targetWind = 0;
};

const onToggle = (event) => {
    enabled = Boolean(event.detail?.enabled);
    applyVisibility();
};

const onMotionPreferenceChange = (event) => {
    reducedMotion = event.matches;
    applyVisibility();
};

export const getSnowEnabled = () => {
    try {
        return window.localStorage.getItem(STORAGE_KEY) !== "false";
    } catch (error) {
        return true;
    }
};

export const setSnowEnabled = (nextEnabled) => {
    enabled = Boolean(nextEnabled);
    try {
        window.localStorage.setItem(STORAGE_KEY, String(enabled));
    } catch (error) {
        // Keep the in-memory preference when storage is unavailable.
    }
    window.dispatchEvent(new CustomEvent(TOGGLE_EVENT, { detail: { enabled } }));
    applyVisibility();
};

export const Snow = {
    setIntensity(nextIntensity) {
        const numericIntensity = Number(nextIntensity);
        if (!Number.isFinite(numericIntensity)) return;
        intensity = clamp(numericIntensity, 0, 1);
        syncFlakes();
    },
    pause() {
        manuallyPaused = true;
        applyVisibility();
    },
    resume() {
        manuallyPaused = false;
        applyVisibility();
    },
    setEnabled: setSnowEnabled,
    isEnabled: getSnowEnabled,
    burst() {
        if (!enabled || reducedMotion || isFullscreen || isHidden || manuallyPaused) return;
        burstFlakes = Array.from({ length: 16 }, () => ({
            x: Math.random() * width,
            y: -10 - Math.random() * height * 0.3,
            size: 2 + Math.random() * 3,
            speed: 42 + Math.random() * 64,
            sway: 12 + Math.random() * 20,
            phase: randomBetween(0, Math.PI * 2),
            opacity: 0.25 + Math.random() * 0.55,
            life: 1.2 + Math.random() * 0.7,
        }));
        scheduleFrame();
    },
    start() {
        if (canvas) return () => {};

        enabled = getSnowEnabled();
        mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
        reducedMotion = mediaQuery.matches;
        canvas = document.createElement("canvas");
        canvas.id = "snow-bg";
        canvas.setAttribute("aria-hidden", "true");
        context = canvas.getContext("2d", { alpha: true });

        if (!context) {
            canvas = null;
            return () => {};
        }

        const root = document.getElementById("root");
        (root || document.body).insertBefore(canvas, (root || document.body).firstChild);
        spriteSets = createSpriteSets();
        isHidden = document.visibilityState === "hidden";
        isFullscreen = Boolean(document.fullscreenElement);
        resizeCanvas();
        applyVisibility();

        window.addEventListener("resize", onResize, { passive: true });
        window.addEventListener("pointermove", onPointerMove, { passive: true });
        window.addEventListener("pointerleave", onPointerLeave);
        document.addEventListener("visibilitychange", onVisibilityChange);
        document.addEventListener("fullscreenchange", onFullscreenChange);
        window.addEventListener(TOGGLE_EVENT, onToggle);
        mediaQuery.addEventListener("change", onMotionPreferenceChange);

        return () => {
            stopFrame();
            window.clearTimeout(resizeTimeout);
            window.removeEventListener("resize", onResize);
            window.removeEventListener("pointermove", onPointerMove);
            window.removeEventListener("pointerleave", onPointerLeave);
            document.removeEventListener("visibilitychange", onVisibilityChange);
            document.removeEventListener("fullscreenchange", onFullscreenChange);
            window.removeEventListener(TOGGLE_EVENT, onToggle);
            mediaQuery?.removeEventListener("change", onMotionPreferenceChange);
            canvas?.remove();
            canvas = null;
            context = null;
            flakes = [];
            burstFlakes = [];
            spriteSets = null;
        };
    },
};

if (typeof window !== "undefined") {
    window.Snow = Snow;
}
