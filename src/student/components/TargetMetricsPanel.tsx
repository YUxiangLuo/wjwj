import type { TargetAnalysisMetrics } from "@/domain/experiment/analysis-types";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { METHOD_META, type MethodKey } from "../pages/stages/analysis-utils";
import { formatStatistic } from "@/utils/statistic-format";

export function availableTargetMethods(target: TargetAnalysisMetrics): MethodKey[] {
    return (Object.keys(METHOD_META) as MethodKey[]).filter(method => target.methods[method].sampleSize !== null);
}

export function formatTargetEstimate(value: number | null, kind: "mean" | "proportion", unit = "") {
    if (value === null) return "—";
    if (kind === "proportion") return `${formatStatistic(value * 100, 2)}%`;
    return `${formatStatistic(value)}${unit ? ` ${unit}` : ""}`;
}

export function formatTargetMargin(value: number | null, kind: "mean" | "proportion", unit = "") {
    if (value === null) return "—";
    if (kind === "proportion") return `±${formatStatistic(value * 100, 2)} 个百分点`;
    return `±${formatStatistic(value)}${unit ? ` ${unit}` : ""}`;
}

/** Compare the target estimates first; keep technical diagnostics available below. */
export function TargetMetricsPanel({ target, methods = availableTargetMethods(target) }: {
    target: TargetAnalysisMetrics;
    methods?: MethodKey[];
}) {
    const { contract } = target.contract;
    const kind = contract.target.kind;
    const formatEstimate = (value: number | null) => formatTargetEstimate(value, kind, target.unit);
    const formatMargin = (value: number | null) => formatTargetMargin(value, kind, target.unit);
    const simpleMargin = target.methods.simple?.marginOfError;
    const systematicMargin = target.methods.systematic?.marginOfError;
    const systematicMuchTighter = simpleMargin != null && systematicMargin != null
        && simpleMargin > 0
        && systematicMargin * 3 < simpleMargin
        && methods.includes("simple")
        && methods.includes("systematic");

    return <section className="min-w-0 space-y-5" data-testid="student-target-metrics">
        <PageHeader border={false} className="flex-wrap items-center">
            <div className="min-w-0 space-y-2">
                <h2 className="text-section-title font-semibold text-foreground">研究目标结果</h2>
                <p className="text-label text-muted-foreground">{target.plannedMarginOfError !== null ? <>本次规划误差半宽：<strong className="font-semibold text-foreground">{formatMargin(target.plannedMarginOfError)}</strong></> : "本次尚未设置可比较的规划误差半宽"}</p>
            </div>
            <div
                className="min-w-0 rounded-surface border border-auxiliary-border bg-auxiliary-muted px-4 py-2.5"
                data-testid="student-target-population-tile"
            >
                <p className="text-meta font-medium text-auxiliary-strong">虚拟总体真值 · 用于教学对照</p>
                <p className="mt-1 text-section-title font-semibold tabular-nums text-auxiliary-strong" data-testid="student-target-population-value">{formatEstimate(target.populationValue)}</p>
            </div>
        </PageHeader>
        <div role="region" aria-label="研究目标结果表，可横向滚动" tabIndex={0} className="max-w-full overflow-auto rounded-surface border border-outline-variant outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <table className="w-full min-w-[42rem] text-left text-label">
                <caption className="sr-only">已完成抽样方法的目标估计与规划精度比较</caption>
                <thead className="bg-surface-container text-foreground">
                    <tr>
                        <th scope="col" className="px-4 py-3 font-semibold">抽样方法</th>
                        <th scope="col" className="px-4 py-3 font-semibold">实际入样量</th>
                        <th scope="col" className="px-4 py-3 font-semibold">目标估计</th>
                        <th scope="col" className="px-4 py-3 font-semibold">{target.confidenceLevel}% 正态近似教学半宽</th>
                        <th scope="col" className="px-4 py-3 font-semibold">与规划半宽比较</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant bg-surface-container-lowest">
                    {methods.map(method => {
                        const metrics = target.methods[method];
                        const comparable = metrics.marginOfError !== null && target.plannedMarginOfError !== null;
                        const meetsTarget = comparable && metrics.marginOfError! <= target.plannedMarginOfError! * (1 + 1e-9);
                        return <tr key={method} data-testid={`student-target-method-${method}`} className="transition-colors duration-100 hover:bg-surface-container-low">
                            <th scope="row" className="px-4 py-3 font-medium text-foreground">{METHOD_META[method].label}</th>
                            <td className="px-4 py-3 tabular-nums">{metrics.sampleSize?.toLocaleString() ?? "—"}</td>
                            <td className="px-4 py-3 font-semibold tabular-nums">{formatEstimate(metrics.estimate)}</td>
                            <td className="px-4 py-3 tabular-nums">{formatMargin(metrics.marginOfError)}</td>
                            <td className="px-4 py-3"><StatusBadge intent={!comparable ? "neutral" : meetsTarget ? "success" : "warning"}>{!comparable ? "暂不可比较" : meetsTarget ? "半宽达标" : "半宽未达标"}</StatusBadge></td>
                        </tr>;
                    })}
                </tbody>
            </table>
        </div>
        <p className="text-meta text-muted-foreground" data-testid="student-target-margin-caveat">设计标准误依赖教学系统已知的完整虚拟总体；现实调查通常不知道总体真值，不能仅凭当前样本得到这些数值。正态近似教学半宽 = z × 设计标准误；它不表示覆盖率已经验证，也不是正式置信区间。半宽达标只表示本次达到规划精度，不能单独证明无偏、代表性或某种方法更好。{systematicMuchTighter ? <span data-testid="student-target-systematic-caveat"> 系统抽样半宽更小通常源于总体排序，不能推断「系统抽样总是更准」。</span> : null}</p>
        {target.contract.inferred && <p className="text-meta leading-relaxed text-muted-foreground">当前研究目标由对照变量推断：{contract.researchQuestion}</p>}
        <details className="border-t border-border pt-4">
            <summary className="cursor-pointer text-label font-medium text-foreground">查看标准误、等效样本量与近似条件</summary>
            <p className="mt-3 text-meta leading-relaxed text-muted-foreground">下列提示用于筛查，样本数 30、事件数 5 等经验阈值不是充分条件。等效 SRS 样本量用于表达设计精度，不是实际调查人数。</p>
            <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,24rem),1fr))] gap-3">
                {methods.map(method => {
                    const metrics = target.methods[method];
                    const reason = metrics.reliability.reasons.length > 0 ? metrics.reliability.reasons.join("；")
                        : metrics.reliability.status === "ok"
                            ? metrics.standardError === 0 ? "已知设计下估计不随抽样变化" : "未触发筛查提示；区间覆盖率尚未验证"
                            : metrics.reliability.status === "census" ? "覆盖完整虚拟总体" : "暂无可用的近似条件评估。";
                    return <section key={method} className="space-y-3 rounded-surface border border-outline-variant bg-surface-container-low p-4">
                        <h3 className="text-label font-medium">{METHOD_META[method].label}</h3>
                        <dl className="grid grid-cols-2 gap-3 text-meta">
                            <div><dt className="text-muted-foreground">{kind === "proportion" ? "设计 SE（百分点）" : `设计 SE${target.unit ? `（${target.unit}）` : ""}`}</dt><dd className="mt-1 font-medium tabular-nums">{metrics.standardError === null ? "—" : formatStatistic(kind === "proportion" ? metrics.standardError * 100 : metrics.standardError)}</dd></div>
                            <div><dt className="text-muted-foreground">等效 SRS 样本量</dt><dd className="mt-1 font-medium tabular-nums">{metrics.effectiveSampleSize?.toFixed(0) ?? "—"}</dd></div>
                        </dl>
                        <p className={`text-meta leading-relaxed ${metrics.reliability.status === "caution" ? "text-warning" : "text-muted-foreground"}`}>{reason}</p>
                    </section>;
                })}
            </div>
        </details>
    </section>;
}
