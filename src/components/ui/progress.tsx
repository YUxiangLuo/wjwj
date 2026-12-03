import * as React from "react";
import MuiLinearProgress from "@mui/material/LinearProgress";

import type { AccessibleNameProps } from "@/components/ui/accessible-name";
import { cn } from "@/lib/utils";

type ProgressIntent =
  | "primary"
  | "success"
  | "warning"
  | "destructive"
  | "tertiary"
  | "auxiliary";

const progressIntentBarClasses: Record<ProgressIntent, string> = {
  primary: "[&_.MuiLinearProgress-bar]:bg-primary",
  success: "[&_.MuiLinearProgress-bar]:bg-success",
  warning: "[&_.MuiLinearProgress-bar]:bg-warning",
  destructive: "[&_.MuiLinearProgress-bar]:bg-destructive",
  tertiary: "[&_.MuiLinearProgress-bar]:bg-tertiary",
  auxiliary: "[&_.MuiLinearProgress-bar]:bg-auxiliary",
};

type ProgressProps = Omit<React.ComponentProps<"div">, "aria-label" | "aria-labelledby"> & {
  value?: number | null;
  max?: number;
  intent?: ProgressIntent;
} & AccessibleNameProps;

function Progress({
  className,
  value,
  max = 100,
  intent = "primary",
  ...props
}: ProgressProps) {
  const safeMax = max > 0 ? max : 100;
  const normalized = Math.min(100, Math.max(0, ((value ?? 0) / safeMax) * 100));

  return (
    <MuiLinearProgress
      variant="determinate"
      value={normalized}
      data-slot="progress"
      data-intent={intent}
      className={cn(
        "relative h-2 w-full overflow-hidden rounded-pill bg-surface-container-high [&_.MuiLinearProgress-bar]:rounded-pill",
        progressIntentBarClasses[intent],
        className,
      )}
      {...(props as Omit<React.ComponentProps<typeof MuiLinearProgress>, "value" | "variant">)}
    />
  );
}

export { Progress };
export type { ProgressIntent };
