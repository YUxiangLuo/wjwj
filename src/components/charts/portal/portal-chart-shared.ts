import type { StatusBadgeIntent } from "@/components/StatusBadge";
import type { ExecutiveChartTokens } from "../echarts-theme";

export type TaskProgressStatusKey =
    | "not_started"
    | "stage1"
    | "stage2"
    | "stage3"
    | "stage4"
    | "stage5"
    | "submitted"
    | "graded"
    | "rejected";

export type TaskProgressFilterValue = "all" | "in_progress" | TaskProgressStatusKey;

export interface TaskProgressStatusMeta {
    key: TaskProgressStatusKey;
    shortLabel: string;
    label: string;
    intent: StatusBadgeIntent;
    dotClass: string;
    textClass: string;
}

export const TASK_PROGRESS_STATUS_META: readonly TaskProgressStatusMeta[] = [
    {
        key: "not_started",
        shortLabel: "未开始",
        label: "未开始",
        intent: "neutral",
        dotClass: "bg-chart-1",
        textClass: "text-muted-foreground",
    },
    {
        key: "stage1",
        shortLabel: "阶段 1",
        label: "商业问卷设计",
        intent: "info",
        dotClass: "bg-chart-3",
        textClass: "text-info",
    },
    {
        key: "stage2",
        shortLabel: "阶段 2",
        label: "首轮试投发放",
        intent: "auxiliary",
        dotClass: "bg-auxiliary",
        textClass: "text-auxiliary-strong",
    },
    {
        key: "stage3",
        shortLabel: "阶段 3",
        label: "回收质检与诊断",
        intent: "auxiliary",
        dotClass: "bg-chart-4",
        textClass: "text-auxiliary-strong",
    },
    {
        key: "stage4",
        shortLabel: "阶段 4",
        label: "调整思路与二轮投放",
        intent: "primary",
        dotClass: "bg-chart-2",
        textClass: "text-primary",
    },
    {
        key: "stage5",
        shortLabel: "阶段 5",
        label: "商务分析与决策报告",
        intent: "warning",
        dotClass: "bg-chart-5",
        textClass: "text-warning",
    },
    {
        key: "submitted",
        shortLabel: "已提交",
        label: "已提交",
        intent: "warning",
        dotClass: "bg-chart-6",
        textClass: "text-warning",
    },
    {
        key: "graded",
        shortLabel: "已批改",
        label: "已批改",
        intent: "success",
        dotClass: "bg-chart-7",
        textClass: "text-success",
    },
    {
        key: "rejected",
        shortLabel: "已驳回",
        label: "已驳回",
        intent: "destructive",
        dotClass: "bg-chart-8",
        textClass: "text-destructive",
    },
] as const;

export function sanitizeCount(value: number | null | undefined): number {
    return typeof value === "number" && Number.isFinite(value) && value > 0
        ? Math.round(value)
        : 0;
}

export function sanitizeNullableScore(value: number | null | undefined): number | null {
    return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function escapeHtml(text: string): string {
    return text
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;");
}

export function resolveStatusBucketColor(
    key: TaskProgressStatusKey,
    tokens: ExecutiveChartTokens,
): string {
    switch (key) {
        case "not_started":
            return tokens.chart1;
        case "stage1":
            return tokens.chart3;
        case "stage2":
            return tokens.auxiliary;
        case "stage3":
            return tokens.chart4;
        case "stage4":
            return tokens.chart2;
        case "stage5":
            return tokens.chart5;
        case "submitted":
            return tokens.chart6;
        case "graded":
            return tokens.chart7;
        case "rejected":
            return tokens.chart8;
    }
}

export function sanitizeRichText(value: string): string {
    return value
        .replaceAll("{", "（")
        .replaceAll("}", "）")
        .replaceAll("|", "｜");
}

export function extractClickedStatusKey(params: unknown): TaskProgressStatusKey | null {
    if (!params || typeof params !== "object") return null;
    const record = params as {
        data?: unknown;
        name?: unknown;
    };
    if (record.data && typeof record.data === "object") {
        const key = (record.data as { statusKey?: unknown }).statusKey;
        if (typeof key === "string" && TASK_PROGRESS_STATUS_META.some((m) => m.key === key)) {
            return key as TaskProgressStatusKey;
        }
    }
    if (typeof record.name === "string") {
        const matched = TASK_PROGRESS_STATUS_META.find(
            (m) => m.shortLabel === record.name || m.label === record.name,
        );
        if (matched) return matched.key;
    }
    return null;
}

