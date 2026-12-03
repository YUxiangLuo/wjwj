import type { SavedAnalysisView } from "@/domain/variables/types";
import { AnalysisResultChart } from "@/components/charts/AnalysisResultChart";

const value = (input: number | null | undefined, digits = 4) => (input == null || !Number.isFinite(input)) ? "—" : input.toLocaleString("zh-CN", {
    maximumFractionDigits: digits,
    notation: input !== 0 && Math.abs(input) < 10 ** -digits ? "scientific" : "standard",
});
const methodLabels: Record<SavedAnalysisView["config"]["method"], string> = {
    simple: "简单随机抽样",
    systematic: "系统抽样",
    pps: "PPS 抽样",
    stratified: "分层抽样",
};

function rawCategoryValue(input: string | number | boolean | null) {
    if (typeof input === "string") return `文本“${input}”`;
    if (typeof input === "number") return `数字 ${input}`;
    if (typeof input === "boolean") return `布尔 ${input}`;
    return "空值 null";
}

export function AnalysisResultTable({ record }: { record: SavedAnalysisView }) {
    const result = record.result;
    const description = result.kind === "crosstab"
        ? `按「${result.groupLabel}」细分客群交叉对比（${result.weighted ? "设计加权估计" : "未加权样本统计"}；不直接代表因果效应）`
        : result.kind === "numeric"
            ? result.weighted
                ? "设计加权比率点估计（不提供标准误、置信区间或加权分位数）；不声明估计量无偏。"
                : "未加权样本描述；分位数采用 R7，SD 是样本标准差，不是标准误；不提供置信区间。"
            : result.weighted
                ? "设计加权类别比例；原始频数未加权，加权比例以有效记录的权重和为分母；不提供标准误或置信区间，不声明估计量无偏。"
                : "未加权类别频数与样本比例；比例以有效样本数为分母；不提供置信区间。";
    const caption = (
        <caption className="mb-3 text-left text-meta text-muted-foreground">
            {description} · 样本 {result.sampleCount} · 有效 {result.validCount} · 缺失 {result.missingCount}
            {record.variable.unit && ` · 单位：${record.variable.unit}`}
            {result.kind === "categorical" && " · 各类别比例独立四舍五入，显示合计可能不等于 100%；底层计算使用未舍入值"}
        </caption>
    );

    if (result.kind === "crosstab") {
        if (result.targetKind === "numeric") {
            return (
                <table className="w-full text-label">
                    {caption}
                    <thead className="bg-surface-container text-foreground">
                        <tr className="border-b border-outline-variant">
                            <th scope="col" className="px-3 py-2.5 text-left font-semibold">{result.groupLabel}</th>
                            <th scope="col" className="px-3 py-2.5 text-right font-semibold">有效样本数</th>
                            <th scope="col" className="px-3 py-2.5 text-right font-semibold">{result.weighted ? "加权均值" : "组内均值"}</th>
                            {!result.weighted && <th scope="col" className="px-3 py-2.5 text-right font-semibold">样本标准差（SD）</th>}
                        </tr>
                    </thead>
                    <tbody>
                        {result.groups.length === 0 ? (
                            <tr className="border-b border-outline-variant">
                                <td colSpan={result.weighted ? 3 : 4} className="p-4 text-center text-muted-foreground">
                                    当前分组维度下暂无有效交叉样本记录（请确认该分组变量与目标指标均已有效回收）
                                </td>
                            </tr>
                        ) : result.groups.map((grp, idx) => (
                            <tr className="border-b border-outline-variant transition-colors duration-100 hover:bg-surface-container-low" key={`${String(grp.groupValue)}-${idx}`}>
                                <td className="px-3 py-2 font-medium">{grp.groupLabel}</td>
                                <td className="px-3 py-2 text-right tabular-nums">{grp.validCount}</td>
                                <td className="px-3 py-2 text-right tabular-nums">{value(grp.mean, 2)}</td>
                                {!result.weighted && <td className="px-3 py-2 text-right tabular-nums">{value(grp.sampleStandardDeviation, 2)}</td>}
                            </tr>
                        ))}
                    </tbody>
                </table>
            );
        }
        const headers = result.groups.find((grp) => (grp.categories?.length ?? 0) > 0)?.categories ?? [];
        return (
            <table className="w-full text-label">
                {caption}
                <thead className="bg-surface-container text-foreground">
                    <tr className="border-b border-outline-variant">
                        <th scope="col" className="px-3 py-2.5 text-left font-semibold">{result.groupLabel}</th>
                        <th scope="col" className="px-3 py-2.5 text-right font-semibold">有效数</th>
                        {headers.map((cat, idx) => (
                            <th scope="col" key={idx} className="px-3 py-2.5 text-right font-semibold">{cat.label}</th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {result.groups.length === 0 ? (
                        <tr className="border-b border-outline-variant">
                            <td colSpan={2 + headers.length} className="p-4 text-center text-muted-foreground">
                                当前分组维度下暂无有效交叉样本记录（请确认该分组变量与目标指标均已有效回收）
                            </td>
                        </tr>
                    ) : result.groups.map((grp, idx) => (
                        <tr className="border-b border-outline-variant transition-colors duration-100 hover:bg-surface-container-low" key={`${String(grp.groupValue)}-${idx}`}>
                            <td className="px-3 py-2 font-medium">{grp.groupLabel}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{grp.validCount}</td>
                            {(grp.categories ?? []).map((cat, cIdx) => (
                                <td key={cIdx} className="px-3 py-2 text-right tabular-nums">
                                    {cat.proportion == null ? "—" : `${value(cat.proportion * 100, 1)}%`}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        );
    }

    if (result.kind === "numeric") {
        const rows = [
            ["样本数", result.sampleCount], ["有效数", result.validCount], ["缺失数", result.missingCount], ["均值", result.mean],
            ["样本标准差（SD）", result.sampleStandardDeviation], ["最小值", result.min],
            ["Q1（R7）", result.q1], ["中位数（R7）", result.median], ["Q3（R7）", result.q3], ["最大值", result.max],
        ] as const;
        return (
            <table className="w-full text-label">
                {caption}
                <thead className="bg-surface-container text-foreground">
                    <tr className="border-b border-outline-variant">
                        <th scope="col" className="px-3 py-2.5 text-left font-semibold">统计量</th>
                        <th scope="col" className="px-3 py-2.5 text-right font-semibold">数值</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map(([label, item]) => (
                        <tr className="border-b border-outline-variant transition-colors duration-100 hover:bg-surface-container-low" key={label}>
                            <th scope="row" className="px-3 py-2 text-left font-medium text-foreground">{label}</th>
                            <td className="px-3 py-2 text-right tabular-nums">{value(item)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        );
    }
    const duplicateLabels = new Set(result.categories.filter((item, index, categories) => categories.some((other, otherIndex) => otherIndex !== index && other.label === item.label)).map(item => item.label));
    return (
        <table className="w-full text-label">
            {caption}
            <thead className="bg-surface-container text-foreground">
                <tr className="border-b border-outline-variant">
                    <th scope="col" className="px-3 py-2.5 text-left font-semibold">类别</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-semibold">原始频数</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-semibold">{result.weighted ? "加权比例" : "样本比例"}</th>
                </tr>
            </thead>
            <tbody>
                {result.categories.map((item, index) => (
                    <tr className="border-b border-outline-variant transition-colors duration-100 hover:bg-surface-container-low" key={`${String(item.value)}-${index}`}>
                        <td className="px-3 py-2">{item.label}{duplicateLabels.has(item.label) && <span className="ml-1 text-meta text-muted-foreground">（原值：{rawCategoryValue(item.value)}）</span>}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{item.count}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{item.proportion == null ? "—" : `${value(item.proportion * 100, 2)}%`}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

export function AnalysisAppendices({ records }: { records: SavedAnalysisView[] }) {
    if (!records.length) return null;
    return <section className="mt-8 space-y-5 border-t border-outline-variant pt-6" aria-label="分析附录" data-testid="analysis-appendices">
        <div><h2 className="text-section-title font-semibold">分析附录</h2><p className="text-meta text-muted-foreground">附录位于正文之后，不计入报告正文字数。</p></div>
        {records.map((record, index) => <article className="rounded-surface border border-outline-variant bg-surface-container-lowest p-4" key={record.id}>
            <h3 className="text-subheading font-semibold">附录 {index + 1}：{record.config.question}</h3>
            <p className="mt-1 text-meta text-muted-foreground">
                {record.variable.label}（{record.variable.field}）
                {record.config.groupByField ? ` × 分组：${record.config.groupByField}` : ""}
                {" · "}{methodLabels[record.config.method]}
                {record.waveNumber ? ` · 第 ${record.waveNumber} 轮` : ""}
                {" · "}{record.result.weighted ? "加权" : "未加权"}
            </p>
            <p className="mt-1 break-all text-meta text-muted-foreground">数据来源标识 <span className="font-mono">{record.source}</span> · 字典修订号 {record.dictionaryRevision} · 抽样代次 {record.samplingGeneration} · 算法版本 {record.algorithmVersion}</p>
            {record.stale && <p className="mt-2 text-label text-warning">此结果来源已过期，仅供查看；请移除引用或重新运行后再提交。</p>}
            <AnalysisResultChart
                record={record}
                className="mt-3"
                testId={`appendix-result-chart-${record.id}`}
            />
            <div
                role="region"
                aria-label={`附录 ${index + 1} 数据表`}
                tabIndex={0}
                className="mt-3 overflow-x-auto rounded-control border border-outline-variant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
                <AnalysisResultTable record={record} />
            </div>
        </article>)}
    </section>;
}
