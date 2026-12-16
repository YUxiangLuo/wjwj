import { describe, expect, test } from "bun:test";
import { buildPopulationNumericStats } from "../../domain/statistics/population";
import { performSystematicSampling } from "../../domain/statistics/sampling";
import { calculateFinitePopulationSampleSize, finitePopulationS2ToSigma2 } from "../../student/experiment/sample-plan";
import {
    computeFreshFulfillmentPlan,
    computeSaasBudgetPlan,
    computeTeaPricingPlan,
    computeYouthHappinessPlan,
    createFreshFulfillmentPopulation,
    createNevTestDrivePopulation,
    createSaasBudgetPopulation,
    createTeaPricingPopulation,
    createVipRenewalPopulation,
    createYouthHappinessPopulation,
    DOGFOOD_NAMES,
} from "./dogfood-fixtures";

function uniqueCount<T>(values: T[]) {
    return new Set(values).size;
}

function mean(values: number[]) {
    return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function correlation(left: number[], right: number[]) {
    const leftMean = mean(left);
    const rightMean = mean(right);
    const numerator = left.reduce((sum, value, index) => sum + (value - leftMean) * (right[index]! - rightMean), 0);
    const leftSquares = left.reduce((sum, value) => sum + (value - leftMean) ** 2, 0);
    const rightSquares = right.reduce((sum, value) => sum + (value - rightMean) ** 2, 0);
    return numerator / Math.sqrt(leftSquares * rightSquares);
}

describe("business statistics demo research fixtures", () => {
    test("the catalog contains six distinct business statistics cases led by the Youth Happiness flagship", () => {
        const topics = [
            DOGFOOD_NAMES.topicA,
            DOGFOOD_NAMES.topicTea,
            DOGFOOD_NAMES.topicB,
            DOGFOOD_NAMES.topicC,
            DOGFOOD_NAMES.topicD,
            DOGFOOD_NAMES.topicE,
        ];
        expect(uniqueCount(topics)).toBe(6);
        expect(topics[0]).toBe("青年幸福感与悦己消费商务统计调查");
        expect(topics[1]).toBe("新锐现制茶饮新品定价与支付意愿调研");
    });

    test("youth happiness flagship case is deterministic, bounded and exhibits realistic stage heterogeneity", () => {
        const first = createYouthHappinessPopulation();
        const second = createYouthHappinessPopulation();
        expect(first).toEqual(second);
        expect(first).toHaveLength(240);
        expect(uniqueCount(first.map((row) => row.青年编号))).toBe(240);
        const stageNames = [
            "高校在读与初入职场(18-22岁)",
            "职场成长期青年(23-27岁)",
            "职场熟龄与成家期(28-35岁)",
        ] as const;
        expect(new Set(first.map((row) => row.青年发展阶段))).toEqual(new Set(stageNames));
        expect(new Set(first.map((row) => row.城市线级))).toEqual(new Set(["一线城市", "新一线城市", "二线城市"]));
        expect(first.every((row) => row.生活幸福感得分 >= 2.4 && row.生活幸福感得分 <= 9.6)).toBe(true);
        expect(uniqueCount(first.map((row) => row.生活幸福感得分))).toBeGreaterThan(35);
        for (const [stage, count] of [
            [stageNames[0], 72],
            [stageNames[1], 108],
            [stageNames[2], 60],
        ] as const) {
            expect(first.filter((row) => row.青年发展阶段 === stage)).toHaveLength(count);
        }
        expect(new Set(first.map((row) => row.常住社区商圈)).size).toBe(9);
        expect(first.some((row) => row.每周线下减压活动时长 === 0)).toBe(true);
        expect(first.filter((row) => row.青年商业配套满意度 === null)).toHaveLength(22);

        const stageMeans = stageNames.map((stage) => (
            mean(first.filter((row) => row.青年发展阶段 === stage).map((row) => row.生活幸福感得分))
        ));
        // 23-27岁职场成长期青年 is the happiness valley (< 18-22岁 < 28-35岁) with > 1.8pt spread
        expect(stageMeans[1]!).toBeLessThan(stageMeans[0]!);
        expect(stageMeans[0]!).toBeLessThan(stageMeans[2]!);
        expect(Math.max(...stageMeans) - Math.min(...stageMeans)).toBeGreaterThan(1.8);
    });

    test("tea pricing case remains deterministic, bounded and varied across unequal member-tier strata", () => {
        const first = createTeaPricingPopulation();
        const second = createTeaPricingPopulation();
        expect(first).toEqual(second);
        expect(first).toHaveLength(240);
        expect(uniqueCount(first.map((row) => row.会员编号))).toBe(240);
        for (const [tier, count] of [["普通会员", 96], ["银卡会员", 84], ["黑金会员", 60]] as const) {
            expect(first.filter((row) => row.会员等级 === tier)).toHaveLength(count);
        }
        expect(first.some((row) => row.近一月领券核销次数 === 0)).toBe(true);
        expect(first.some((row) => row.门店小程序体验评分 === null)).toBe(true);
    });

    test("fresh fulfillment frame crosses warehouses with peak slots and contains a strong PPS size signal", () => {
        const rows = createFreshFulfillmentPopulation();
        const pairs = new Set(rows.map((row) => `${row.前置仓门店}|${row.晚高峰时段}`));
        expect(pairs.size).toBe(16);
        for (const wh of ["陆家嘴仓", "张江仓", "静安仓", "徐汇仓"]) {
            expect(rows.filter((row) => row.前置仓门店 === wh)).toHaveLength(24);
        }
        expect(correlation(rows.map((row) => row.平均履约等待时长), rows.map((row) => row.历史日均客单量))).toBeGreaterThan(0.75);
        expect(rows.every((row) => row.平均履约等待时长 > 0 && row.历史日均客单量 > 0 && row.当班拣货员人数 > 0)).toBe(true);
    });

    test("SaaS budget small population crosses industries with scale bands and preserves valid zero budgets", () => {
        const rows = createSaasBudgetPopulation();
        expect(rows).toHaveLength(32);
        expect(rows.some((row) => row.年度增购预算 === 0)).toBe(true);
        for (const industry of ["智能制造", "连锁零售", "现代物流", "金融科技"]) {
            const group = rows.filter((row) => row.所属行业 === industry);
            expect(group).toHaveLength(8);
            expect(group.filter((row) => row.是否部署私有云 === "是")).toHaveLength(4);
            expect(group.filter((row) => row.是否部署私有云 === "否")).toHaveLength(4);
        }
    });

    test("VIP renewal population exhibits strong heterogeneity across activity strata", () => {
        const rows = createVipRenewalPopulation();
        expect(rows).toHaveLength(200);
        const rates = ["高频活跃", "中频稳定", "低频沉默", "濒临流失"].map((tier) => {
            const sub = rows.filter((row) => row.近半年活跃度 === tier);
            expect(sub).toHaveLength(50);
            return sub.filter((row) => row.续费意向 === "明确续费").length / sub.length;
        });
        expect(rates[0]!).toBeGreaterThan(rates[1]!);
        expect(rates[1]!).toBeGreaterThan(rates[2]!);
        expect(rates[2]!).toBeGreaterThan(rates[3]!);
    });

    test("NEV test-drive frame exposes both store-level implicit stratification and K=4 arrival periodicity", () => {
        const rows = createNevTestDrivePopulation();
        expect(rows).toHaveLength(360);
        expect(uniqueCount(rows.map((row) => row.试驾编号))).toBe(360);
        const sampleSize = calculateFinitePopulationSampleSize({
            confidenceLevel: "95",
            marginOfError: 9,
            populationSize: rows.length,
            designEffect: 1,
            nonResponseRate: 0,
        });
        expect(sampleSize).toBe(90);
        const estimates = [0, 0.25, 0.5, 0.75].map((randomStart) => {
            const sample = performSystematicSampling(rows, sampleSize!, () => randomStart);
            expect(sample.interval).toBe(4);
            expect(uniqueCount(sample.data.map((row) => row.到店时段周期))).toBe(1);
            return sample.data.filter((row) => row.是否高意向锁单 === "是").length / sample.data.length;
        });
        expect(Math.max(...estimates) - Math.min(...estimates)).toBeGreaterThan(0.25);
    });

    test("all six populations and mean plans stay inside their declared frames", () => {
        const populations = [
            createYouthHappinessPopulation(),
            createTeaPricingPopulation(),
            createSaasBudgetPopulation(),
            createVipRenewalPopulation(),
            createFreshFulfillmentPopulation(),
            createNevTestDrivePopulation(),
        ];
        expect(populations.map((rows) => rows.length)).toEqual([240, 240, 32, 200, 96, 360]);
        for (const [population, field, plan] of [
            [createYouthHappinessPopulation(), "生活幸福感得分", computeYouthHappinessPlan()],
            [createTeaPricingPopulation(), "最高支付意愿", computeTeaPricingPlan()],
            [createSaasBudgetPopulation(), "年度增购预算", computeSaasBudgetPlan()],
            [createFreshFulfillmentPopulation(), "平均履约等待时长", computeFreshFulfillmentPlan()],
        ] as const) {
            const stats = buildPopulationNumericStats(population, [field])[field]!;
            expect(plan.populationVariance).toBeCloseTo(finitePopulationS2ToSigma2(stats.variance, stats.count)!, 12);
            expect(plan.recommendedSize).toBeGreaterThan(0);
            expect(plan.recommendedSize).toBeLessThanOrEqual(population.length);
        }
    });
});
