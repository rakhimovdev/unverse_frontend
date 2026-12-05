import { resolveListeningAudioURL } from "./audioUrls";

describe("resolveListeningAudioURL", () => {
    it("keeps absolute external audio URLs unchanged", () => {
        const url = "https://res.cloudinary.com/bandup/audio/listening.m4a";

        expect(
            resolveListeningAudioURL({
                audioUrl: url,
                testId: "test-1"
            })
        ).toBe(url);
    });

    it("routes stored upload paths through the backend audio endpoint", () => {
        expect(
            resolveListeningAudioURL({
                audioPath: "/uploads/listening test.mp3",
                testId: "test-1",
                partIndex: 2
            })
        ).toBe("/api/testl/audio/test-1?part=2");
    });

    it("replaces absolute legacy upload URLs with the backend audio endpoint", () => {
        expect(
            resolveListeningAudioURL({
                audioUrl: "http://old-host.example/uploads/listening%20test.mp3",
                testId: "test-1"
            })
        ).toBe("/api/testl/audio/test-1?part=0");
    });

    it("resolves relative audio assets against the configured backend root", () => {
        expect(
            resolveListeningAudioURL({
                audioUrl: "/uploads/listening.mp3"
            })
        ).toBe("/uploads/listening.mp3");
    });
});
