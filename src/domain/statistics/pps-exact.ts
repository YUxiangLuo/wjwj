import type { PreparedPPSSampling } from "./sampling";
import type { NumericAccessor } from "./values";
import { StableSum } from "./stable-sum";

function chooseSafeOrigin(raw: Array<number | null>): number {
    let min = Infinity;
    let max = -Infinity;
    for (const value of raw) {
        if (value === null || !Number.isFinite(value)) return raw[0] ?? 0;
        if (value < min) min = value;
        if (value > max) max = value;
    }
    if (!Number.isFinite(min) || !Number.isFinite(max)) return 0;
    const first = raw[0] ?? 0;
    // Keep raw[0] when subtracting it stays finite so skewed zero-anchored inputs
    // retain exact representability checks; fall back to the overflow-safe midrange
    // only when opposite-sign extremes (e.g. +/-1e308) would overflow value - first.
    if (Number.isFinite(min - first) && Number.isFinite(max - first)) return first;
    return min / 2 + max / 2;
}

// With n=1 the Hájek estimate is exactly the selected unit's value. Integrate
// directly against pi, not differences of CDF boundaries near 1: subtracting
// those boundaries loses relative accuracy precisely for the rare units.
function singleUnitStandardErrors(
    prepared: PreparedPPSSampling<Record<string, unknown>>,
    fields: Array<{ key: string; accessor: NumericAccessor }>,
): Record<string, number | null> {
    const frame = prepared.designFrame;
    const probabilities = frame.systematicProbabilities;
    let minProbability = 1;
    for (const p of probabilities) minProbability = Math.min(minProbability, p);
    return Object.fromEntries(fields.map(field => {
        const raw = frame.systematicIndices.map(index => field.accessor(prepared.data[index]!));
        const origin = chooseSafeOrigin(raw);
        const values = raw.map(value => value === null ? NaN : value - origin);
        if (!values.every(Number.isFinite)) return [field.key, null];
        let scale = 0;
        for (const value of values) scale = Math.max(scale, Math.abs(value));
        if (scale === 0) return [field.key, 0];
        const normalized = values.map(value => value / scale);
        const mean = new StableSum();
        for (let i = 0; i < values.length; i++) {
            // Retain the general integrator's conservative representability
            // check rather than silently erasing weighted field contributions.
            const weight = minProbability / probabilities[i]!;
            const recovered = normalized[i]! * weight / weight * scale;
            if (!Number.isFinite(recovered) || (values[i] !== 0 && Math.abs(recovered / values[i]! - 1) > 1e-6)) return [field.key, null];
            mean.add(probabilities[i]! * normalized[i]!);
        }
        let rootVariance = 0;
        for (let i = 0; i < values.length; i++) {
            rootVariance = Math.hypot(rootVariance, Math.sqrt(probabilities[i]!) * (normalized[i]! - mean.value));
        }
        const se = rootVariance * scale;
        return [field.key, !Number.isFinite(se) || (rootVariance > 0 && se === 0) ? null : se];
    }));
}

/**
 * Integrate the Hájek estimator over every random-start interval of the fixed-π
 * systematic design. At a cumulative probability boundary, one selected unit
 * changes to its successor. O(N log N + N × fields), without rare-event simulation.
 */
export function exactPpsStandardErrors(
    prepared: PreparedPPSSampling<Record<string, unknown>>,
    fields: Array<{ key: string; accessor: NumericAccessor }>,
): Record<string, number | null> {
    const { data, designFrame: frame } = prepared;
    const unavailable = () => Object.fromEntries(fields.map(field => [field.key, null]));
    const probabilities = frame.systematicProbabilities;
    let minProbability = 1;
    for (const probability of probabilities) minProbability = Math.min(minProbability, probability);
    if (!(minProbability > 0)) return unavailable();

    const weights = new Float64Array(data.length);
    for (const index of frame.certaintyIndices) weights[index] = minProbability;
    frame.systematicIndices.forEach((index, position) => {
        weights[index] = minProbability / probabilities[position]!;
    });
    const selected = [...frame.certaintyIndices];
    const events: Array<{ position: number; previous: number; next: number; tolerance: number }> = [];
    const cumulativeSum = new StableSum();
    let rawCumulative = 0;
    let cumulative = 0;
    for (let position = 0; position < probabilities.length; position++) {
        const probability = probabilities[position]!;
        cumulativeSum.add(probability);
        const rawUpper = position === probabilities.length - 1 ? frame.systematicSampleSize : cumulativeSum.value;
        // Floating-point resolution must be sufficient to locate this unit's
        // interval. Do not report a spuriously precise result after losing it.
        if (!Number.isFinite(rawUpper) || Math.abs((rawUpper - rawCumulative) - probability) > probability * 1e-6) return unavailable();
        let upper = rawUpper;
        let eventTolerance = 0;
        if (position + 1 < probabilities.length) {
            const nextProbability = probabilities[position + 1]!;
            eventTolerance = Math.min(
                Math.min(probability, nextProbability) * 1e-3,
                32 * Number.EPSILON * rawUpper,
            );
            const nearestInt = Math.round(rawUpper);
            if (nearestInt >= 1 && Math.abs(rawUpper - nearestInt) <= eventTolerance) {
                upper = nearestInt;
            }
        }
        const index = frame.systematicIndices[position]!;
        if (Math.ceil(cumulative) < upper) selected.push(index);
        const boundary = upper - Math.floor(upper);
        if (position + 1 < probabilities.length && boundary > 0) {
            events.push({
                position: boundary,
                previous: index,
                next: frame.systematicIndices[position + 1]!,
                tolerance: eventTolerance,
            });
        }
        rawCumulative = rawUpper;
        cumulative = upper;
    }
    // Match the right-hand limit at start zero, excluding a numerical endpoint
    // just above the integer total probability.
    if (selected.length !== prepared.sampleSize) return unavailable();
    // Direct integration avoids cancellation in the variance calculation, but
    // must not bypass the sampling interval representability checks above.
    if (prepared.sampleSize === 1 && frame.systematicSampleSize === 1) return singleUnitStandardErrors(prepared, fields);
    events.sort((left, right) => left.position - right.position);

    const denominator = new StableSum();
    selected.forEach(index => denominator.add(weights[index]!));
    const accumulators = fields.map(field => {
        const raw = data.map(field.accessor);
        const origin = chooseSafeOrigin(raw);
        const values = raw.map(value => value === null ? NaN : value - origin);
        let valid = values.every(Number.isFinite);
        let scale = 0;
        for (const value of values) scale = Math.max(scale, Math.abs(value));
        scale = scale || 1;
        // Weight scaling alone can erase y * weight even when SE and SE² are
        // representable. Integrate in scaled, centered value units and restore
        // the field's units only after taking the standard deviation.
        const weightedValues = values.map((value, index) => {
            const weight = weights[index]!;
            // A frame containing only certainty units has no random component;
            // units outside that deterministic sample carry no estimator weight.
            if (weight === 0) return 0;
            const product = (value / scale) * weight;
            // Reject loss of a nonzero contribution (including severe subnormal
            // rounding). Neither compensated sums nor hypot can recover it.
            const recovered = product / weight * scale;
            if (!Number.isFinite(product) || !Number.isFinite(recovered)
                || (value !== 0 && Math.abs(recovered / value - 1) > 1e-6)) valid = false;
            return product;
        });
        const numerator = new StableSum();
        if (valid) selected.forEach(index => numerator.add(weightedValues[index]!));
        return { key: field.key, weightedValues, scale, valid, numerator, mean: 0, rootM2: 0 };
    });

    let totalWeight = 0;
    const include = (width: number) => {
        if (!(width > 0)) return;
        const nextWeight = totalWeight + width;
        for (const accumulator of accumulators) {
            if (!accumulator.valid) continue;
            const estimate = accumulator.numerator.value / denominator.value;
            if (!Number.isFinite(estimate) || !(denominator.value > 0)) {
                accumulator.valid = false;
                continue;
            }
            const delta = estimate - accumulator.mean;
            // A rare first interval can be many orders of magnitude shorter
            // than the next. Subtracting the updated mean from the estimate
            // would erase its variance when width / nextWeight rounds to one.
            const scaledDelta = delta * Math.sqrt(totalWeight / nextWeight) * Math.sqrt(width);
            if (delta !== 0 && totalWeight > 0 && scaledDelta === 0) {
                accumulator.valid = false;
                continue;
            }
            // Store sqrt(M2): the standard error can be representable even when
            // its square underflows. hypot scales its arguments before squaring.
            accumulator.rootM2 = Math.hypot(accumulator.rootM2, scaledDelta);
            accumulator.mean = totalWeight >= width
                ? accumulator.mean + delta * (width / nextWeight)
                : estimate - delta * (totalWeight / nextWeight);
        }
        totalWeight = nextWeight;
    };
    let start = 0;
    let eventIndex = 0;
    while (eventIndex < events.length) {
        const first = events[eventIndex]!;
        let groupEnd = eventIndex + 1;
        let anchorPosition = first.position;
        let anchorTolerance = first.tolerance;
        let groupTolerance = first.tolerance;
        while (groupEnd < events.length) {
            const candidate = events[groupEnd]!;
            if (candidate.position - first.position > groupTolerance + candidate.tolerance) break;
            if (candidate.tolerance > groupTolerance) groupTolerance = candidate.tolerance;
            if (candidate.tolerance < anchorTolerance) {
                anchorTolerance = candidate.tolerance;
                anchorPosition = candidate.position;
            }
            groupEnd += 1;
        }
        include(anchorPosition - start);
        for (let i = eventIndex; i < groupEnd; i++) {
            const event = events[i]!;
            denominator.add(-weights[event.previous]!);
            denominator.add(weights[event.next]!);
            for (const accumulator of accumulators) {
                if (!accumulator.valid) continue;
                accumulator.numerator.add(-accumulator.weightedValues[event.previous]!);
                accumulator.numerator.add(accumulator.weightedValues[event.next]!);
            }
        }
        start = anchorPosition;
        eventIndex = groupEnd;
    }
    include(1 - start);
    return Object.fromEntries(accumulators.map(accumulator => {
        const standardError = accumulator.rootM2 / Math.sqrt(totalWeight) * accumulator.scale;
        return [accumulator.key, accumulator.valid && Number.isFinite(standardError)
            && (standardError > 0 || accumulator.rootM2 === 0) ? standardError : null];
    }));
}
