import MuiPaper from "@mui/material/Paper";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

export type KpiStatIntent =
    | "primary"
    | "success"
    | "warning"
    | "info"
    | "destructive"
    | "auxiliary"
    | "tertiary"
    | "neutral";

export interface KpiStatCardProps {
    label: string;
    value: ReactNode;
    hint?: ReactNode;
    icon?: LucideIcon;
    intent?: KpiStatIntent;
    to?: string;
    loading?: boolean;
    testId?: string;
    className?: string;
}

const KPI_INTENT_STYLES: Record<
    KpiStatIntent,
    {
        surface: string;
        accentBar: string | null;
        icon: string;
        value: string;
        chevron: string;
        interactiveBorder: string;
    }
> = {
    neutral: {
        surface: "border-outline-variant bg-surface-container-lowest",
        accentBar: null,
        icon: "text-muted-foreground",
        value: "text-foreground",
        chevron: "text-primary",
        interactiveBorder: "hover:border-primary-border",
    },
    primary: {
        surface: "border-outline-variant bg-surface-container-lowest",
        accentBar: "bg-primary",
        icon: "text-primary",
        value: "text-foreground",
        chevron: "text-primary",
        interactiveBorder: "hover:border-primary-border",
    },
    tertiary: {
        surface: "border-outline-variant bg-surface-container-lowest",
        accentBar: "bg-tertiary",
        icon: "text-tertiary",
        value: "text-foreground",
        chevron: "text-tertiary",
        interactiveBorder: "hover:border-primary-border",
    },
    success: {
        surface: "border-outline-variant bg-surface-container-lowest",
        accentBar: "bg-success",
        icon: "text-success",
        value: "text-foreground",
        chevron: "text-success",
        interactiveBorder: "hover:border-primary-border",
    },
    info: {
        surface: "border-outline-variant bg-surface-container-lowest",
        accentBar: "bg-info",
        icon: "text-info",
        value: "text-foreground",
        chevron: "text-info",
        interactiveBorder: "hover:border-primary-border",
    },
    auxiliary: {
        surface: "border-outline-variant bg-surface-container-lowest",
        accentBar: "bg-auxiliary",
        icon: "text-auxiliary-strong",
        value: "text-foreground",
        chevron: "text-auxiliary-strong",
        interactiveBorder: "hover:border-primary-border",
    },
    warning: {
        surface: "border-warning-border bg-warning-muted",
        accentBar: "bg-warning",
        icon: "text-warning",
        value: "text-warning",
        chevron: "text-warning",
        interactiveBorder: "hover:border-warning",
    },
    destructive: {
        surface: "border-destructive-border bg-destructive-muted",
        accentBar: "bg-destructive",
        icon: "text-destructive",
        value: "text-destructive",
        chevron: "text-destructive",
        interactiveBorder: "hover:border-destructive",
    },
};

export function KpiStatCard({
    label,
    value,
    hint,
    icon: Icon,
    intent = "neutral",
    to,
    loading = false,
    testId,
    className,
}: KpiStatCardProps) {
    const styles = KPI_INTENT_STYLES[intent];
    const isLongTextValue = typeof value === "string" && value.length > 6;
    const content = (
        <MuiPaper
            component="div"
            elevation={0}
            data-slot="kpi-stat-card"
            data-intent={intent}
            className={cn(
                "relative flex h-full flex-col justify-between gap-2 overflow-hidden rounded-surface border px-4 py-3.5 text-card-foreground shadow-surface",
                styles.surface,
                to && cn("transition-shadow duration-100 hover:shadow-surface-hover", styles.interactiveBorder),
                className,
            )}
        >
            {styles.accentBar && (
                <span
                    aria-hidden="true"
                    data-slot="kpi-accent-bar"
                    className={cn("pointer-events-none absolute inset-x-0 top-0 h-[3px]", styles.accentBar)}
                />
            )}
            <div className="min-w-0 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 truncate text-meta font-medium leading-snug text-muted-foreground">
                        {label}
                    </p>
                    {Icon && (
                        <Icon className={cn("h-4 w-4 shrink-0", styles.icon)} aria-hidden="true" />
                    )}
                </div>
                <div
                    data-testid={testId}
                    className={cn(
                        "truncate font-semibold tabular-nums tracking-normal",
                        styles.value,
                        isLongTextValue ? "text-subheading leading-snug" : "text-display leading-tight",
                    )}
                    title={typeof value === "string" ? value : undefined}
                >
                    {loading ? (
                        <span
                            aria-hidden="true"
                            className="inline-block h-8 w-16 animate-pulse rounded-control bg-surface-container-high align-middle"
                        />
                    ) : (
                        value
                    )}
                </div>
            </div>
            {(hint || to) && (
                <div className="flex items-center justify-between gap-1.5 pt-0.5 text-meta text-muted-foreground">
                    <span className="truncate">{hint ?? "查看明细"}</span>
                    {to && <ChevronRight aria-hidden="true" className={cn("h-4 w-4 shrink-0", styles.chevron)} />}
                </div>
            )}
        </MuiPaper>
    );

    if (to) {
        return (
            <Link
                to={to}
                className="block min-w-0 rounded-surface outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
                {content}
            </Link>
        );
    }
    return content;
}
