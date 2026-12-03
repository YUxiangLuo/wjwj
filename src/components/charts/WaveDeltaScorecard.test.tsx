import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";
import { installDomGlobals } from "@/test-utils/dom";
import { getAccessibilityViolations } from "@/test-utils/accessibility";
import { WaveDeltaScorecard, type WaveSnapshotMetric } from "./WaveDeltaScorecard";

let restoreDom: (() => void) | null = null;

beforeAll(() => {
    restoreDom = installDomGlobals("http://localhost/student").restore;
});

afterEach(() => {
    cleanup();
});

afterAll(() => {
    restoreDom?.();
    restoreDom = null;
});

function makeWave(overrides: Partial<WaveSnapshotMetric> = {}): WaveSnapshotMetric {
    return {
        waveNumber: 1,
        label: "第 1 轮",
        methodLabel: "简单随机抽样",
        invitedCount: 40,
        validCount: 28,
        effectiveRatePct: 70,
        invalidCleanedCount: 4,
        maxStratumBiasPp: 8.5,
        primaryStandardError: 2.4,
        unitLabel: "元",
        ...overrides,
    };
}

describe("WaveDeltaScorecard MD3 semantic delta tinting", () => {
    test("tints all 4 delta tiles success-muted when Wave 2 improves over Wave 1", async () => {
        const view = render(
            <WaveDeltaScorecard
                targetSampleSize={120}
                firstWave={makeWave()}
                finalWave={makeWave({
                    waveNumber: 2,
                    label: "第 2 轮",
                    methodLabel: "分层抽样",
                    invitedCount: 120,
                    validCount: 102,
                    effectiveRatePct: 85,
                    maxStratumBiasPp: 2.1,
                    primaryStandardError: 1.2,
                })}
            />,
        );

        for (const key of ["valid", "rate", "bias", "se"] as const) {
            const tile = view.getByTestId(`wave-delta-tile-${key}`);
            expect(tile.getAttribute("data-delta-tone")).toBe("improved");
            expect(tile.className).toContain("bg-success-muted");
            expect(tile.className).toContain("border-success-border");
        }
        expect(view.getByTestId("wave-delta-radar-echart").querySelector("svg")).not.toBeNull();
        expect(view.getByTestId("wave-delta-bar-echart").querySelector("svg")).not.toBeNull();
        expect(await getAccessibilityViolations(view.container)).toEqual([]);
    });

    test("tints regressed metrics warning-muted and unchanged/null metrics surface-container-low", () => {
        const view = render(
            <WaveDeltaScorecard
                firstWave={makeWave({
                    validCount: 40,
                    effectiveRatePct: 80,
                    maxStratumBiasPp: 3.0,
                    primaryStandardError: 1.5,
                })}
                finalWave={makeWave({
                    waveNumber: 2,
                    validCount: 30,
                    effectiveRatePct: 65,
                    maxStratumBiasPp: 9.2,
                    primaryStandardError: 2.1,
                })}
            />,
        );

        for (const key of ["valid", "rate", "bias", "se"] as const) {
            const tile = view.getByTestId(`wave-delta-tile-${key}`);
            expect(tile.getAttribute("data-delta-tone")).toBe("regressed");
            expect(tile.className).toContain("bg-warning-muted");
            expect(tile.className).toContain("border-warning-border");
        }

        cleanup();

        const neutralView = render(
            <WaveDeltaScorecard
                firstWave={makeWave({
                    validCount: 40,
                    effectiveRatePct: 75,
                    maxStratumBiasPp: null,
                    primaryStandardError: null,
                })}
                finalWave={makeWave({
                    waveNumber: 2,
                    validCount: 40,
                    effectiveRatePct: 75,
                    maxStratumBiasPp: null,
                    primaryStandardError: null,
                })}
            />,
        );

        for (const key of ["valid", "rate", "bias", "se"] as const) {
            const tile = neutralView.getByTestId(`wave-delta-tile-${key}`);
            expect(tile.getAttribute("data-delta-tone")).toBe("neutral");
            expect(tile.className).toContain("bg-surface-container-low");
            expect(tile.className).toContain("border-outline-variant");
        }
    });
});
