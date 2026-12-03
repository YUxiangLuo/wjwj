import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const statusBadgeVariants = cva("gap-1 rounded-control border px-2.5 py-0.5 font-medium transition-colors", {
    variants: {
        intent: {
            success: "border-success-border bg-success-muted text-success [a&]:hover:border-success",
            warning: "border-warning-border bg-warning-muted text-warning [a&]:hover:border-warning",
            destructive: "border-destructive-border bg-destructive-muted text-destructive [a&]:hover:border-destructive",
            info: "border-info-border bg-info-muted text-info [a&]:hover:border-info",
            primary: "border-primary-border bg-primary-muted text-primary [a&]:hover:border-primary",
            tertiary: "border-tertiary-border bg-tertiary-muted text-tertiary [a&]:hover:border-tertiary",
            auxiliary: "border-auxiliary-border bg-auxiliary-muted text-auxiliary-strong [a&]:hover:border-auxiliary",
            neutral: "border-outline-variant bg-muted text-muted-foreground [a&]:hover:border-input [a&]:hover:text-foreground",
        },
    },
    defaultVariants: {
        intent: "neutral",
    },
});

type StatusBadgeIntent = NonNullable<VariantProps<typeof statusBadgeVariants>["intent"]>;

const statusBadgeDotClasses: Record<StatusBadgeIntent, string> = {
    success: "bg-success",
    warning: "bg-warning",
    destructive: "bg-destructive",
    info: "bg-info",
    primary: "bg-primary",
    tertiary: "bg-tertiary",
    auxiliary: "bg-auxiliary-strong",
    neutral: "bg-muted-foreground",
};

type StatusBadgeProps = Omit<React.ComponentProps<typeof Badge>, "variant"> &
    VariantProps<typeof statusBadgeVariants> & {
        dot?: boolean;
    };

function StatusBadge({
    className,
    intent = "neutral",
    dot = false,
    asChild = false,
    children,
    ...props
}: StatusBadgeProps) {
    const resolvedIntent: StatusBadgeIntent = intent ?? "neutral";
    const content =
        dot && !asChild ? (
            <>
                <span
                    aria-hidden="true"
                    data-slot="status-badge-dot"
                    className={cn("h-1.5 w-1.5 shrink-0 rounded-circle", statusBadgeDotClasses[resolvedIntent])}
                />
                {children}
            </>
        ) : (
            children
        );

    return (
        <Badge
            variant="outline"
            asChild={asChild}
            data-intent={resolvedIntent}
            className={cn(
                statusBadgeVariants({ intent: resolvedIntent }),
                dot && "[&_.MuiChip-label]:gap-1.5",
                className,
            )}
            {...props}
        >
            {content}
        </Badge>
    );
}

export { StatusBadge };
export type { StatusBadgeIntent };
