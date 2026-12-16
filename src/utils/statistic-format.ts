const DECIMAL_FORMATTERS = new Map<number, Intl.NumberFormat>();

function getDecimalHalfExpandFormatter(digits: number): Intl.NumberFormat {
    let formatter = DECIMAL_FORMATTERS.get(digits);
    if (!formatter) {
        formatter = new Intl.NumberFormat("en-US", {
            minimumFractionDigits: digits,
            maximumFractionDigits: digits,
            useGrouping: false,
            roundingMode: "halfExpand",
        });
        DECIMAL_FORMATTERS.set(digits, formatter);
    }
    return formatter;
}

/** Round using true decimal half-away-from-zero (avoids IEEE-754 binary64 `.toFixed` drift on `.x5`). */
export function formatDecimalHalfExpand(value: number, digits = 1): string {
    if (!Number.isFinite(value)) return "—";
    const safeDigits = Number.isInteger(digits) && digits >= 0 && digits <= 20 ? digits : 1;
    const normalized = Object.is(value, -0) || Math.abs(value) < 0.5 * 10 ** -safeDigits ? 0 : value;
    return getDecimalHalfExpandFormatter(safeDigits).format(normalized);
}

/** Preserve nonzero measurements that fixed decimals would hide. */
export function formatStatistic(value: number, digits = 4): string {
    if (!Number.isFinite(value)) return "—";
    if (value !== 0 && Math.abs(value) < 10 ** -digits) return value.toExponential(3);
    return value.toFixed(digits);
}
