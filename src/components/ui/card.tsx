import * as React from "react";
import MuiPaper from "@mui/material/Paper";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const cardVariants = cva(
  "flex flex-col gap-5 rounded-surface border py-5 text-card-foreground",
  {
    variants: {
      variant: {
        outlined: "border-outline-variant bg-surface-container-lowest shadow-none",
        elevated: "border-outline-variant bg-surface-container-lowest shadow-surface",
        filled: "border-transparent bg-surface-container shadow-none",
      },
      interactive: {
        true: "transition-[border-color,box-shadow] duration-100 hover:border-primary-border hover:shadow-surface-hover",
        false: "",
      },
    },
    defaultVariants: {
      variant: "outlined",
      interactive: false,
    },
  },
);

type CardVariant = NonNullable<VariantProps<typeof cardVariants>["variant"]>;

function Card({
  className,
  variant = "outlined",
  interactive = false,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof cardVariants>) {
  return (
    <MuiPaper
      component="div"
      elevation={0}
      data-slot="card"
      data-variant={variant}
      className={cn(cardVariants({ variant, interactive }), className)}
      {...props}
    />
  );
}

function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={cn(
        "grid auto-rows-min grid-rows-[auto_auto] items-start gap-2 px-5 has-data-[slot=card-action]:grid-cols-[1fr_auto] [.border-b]:pb-5",
        className,
      )}
      {...props}
    />
  );
}

function CardTitle({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-title" className={cn("text-subheading font-semibold text-foreground", className)} {...props} />;
}

function CardDescription({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-description" className={cn("text-label text-muted-foreground", className)} {...props} />;
}

function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-action"
      className={cn("col-start-2 row-span-2 row-start-1 self-start justify-self-end", className)}
      {...props}
    />
  );
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-content" className={cn("px-5", className)} {...props} />;
}

function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div data-slot="card-footer" className={cn("flex items-center px-5 [.border-t]:pt-5", className)} {...props} />
  );
}

export { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle, cardVariants };
export type { CardVariant };
