export type CaseToneIndex = 0 | 1 | 2 | 3 | 4 | 5;

/**
 * Deterministically maps a commercial simulation case (preferring `topicId`,
 * falling back to a stable hash of its display name) to one of the 6 MD3
 * `--task-tone-1..6` CSS slots (`data-task-tone="0..5"`).
 */
export function resolveCaseTone(topicId?: number | null, fallbackName?: string | null): CaseToneIndex {
    if (typeof topicId === "number" && Number.isFinite(topicId) && topicId > 0) {
        return ((((Math.trunc(topicId) - 1) % 6) + 6) % 6) as CaseToneIndex;
    }
    const label = (fallbackName ?? "").trim();
    if (!label) return 0;
    let hash = 0;
    for (let index = 0; index < label.length; index += 1) {
        hash = (hash * 31 + label.charCodeAt(index)) >>> 0;
    }
    return (hash % 6) as CaseToneIndex;
}
