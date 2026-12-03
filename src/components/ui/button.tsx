import * as React from "react";
import MuiButton from "@mui/material/Button";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import type { AccessibleLabelProps } from "@/components/ui/accessible-name";
import { cn } from "@/lib/utils";

// Google Material Design 3 four-tier button emphasis hierarchy:
// - default (Filled): single primary CTA per screen (portal --primary solid)
// - secondary (Filled Tonal): medium-high emphasis (portal --accent pill + --accent-foreground ink)
// - outline (Outlined): medium emphasis (--outline-variant crisp border + --primary ink)
// - ghost (Text): low emphasis (subtle hover state layer, zero chrome)
const buttonVariants = cva(
  "inline-flex min-w-0 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-pill text-label font-medium shadow-none transition-[background-color,border-color,color,box-shadow] duration-100 outline-none disabled:cursor-not-allowed disabled:border-outline-variant disabled:bg-muted disabled:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background aria-invalid:border-destructive aria-invalid:ring-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary-hover hover:shadow-surface active:bg-primary-active",
        destructive:
          "bg-destructive text-destructive-foreground hover:bg-destructive-hover",
        success:
          "bg-success text-success-foreground hover:bg-success-hover",
        outline:
          "border border-outline-variant bg-card text-primary hover:border-primary-border hover:bg-primary-muted",
        secondary:
          "border border-transparent bg-accent text-accent-foreground hover:bg-accent-hover active:bg-accent-hover",
        ghost:
          "bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground active:bg-secondary",
        link: "bg-transparent text-primary underline-offset-4 hover:bg-transparent hover:underline",
      },
      size: {
        default: "h-10 px-5 py-2 has-[>svg]:px-4",
        sm: "h-9 gap-1.5 px-3.5 has-[>svg]:px-3",
        lg: "h-11 px-6 has-[>svg]:px-5",
        icon: "size-10 p-0",
        "icon-sm": "size-9 p-0",
        "icon-lg": "size-11 p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  type,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const mergedClassName = cn(buttonVariants({ variant, size, className }));

  if (asChild) {
    return (
      <Slot
        data-slot="button"
        data-variant={variant}
        data-size={size}
        className={mergedClassName}
        {...props}
      />
    );
  }

  const muiVariant =
    variant === "outline"
      ? "outlined"
      : variant === "ghost" || variant === "link"
        ? "text"
        : "contained";

  return (
    <MuiButton
      disableElevation
      disableRipple
      variant={muiVariant}
      type={type}
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={mergedClassName}
      {...(props as React.ComponentProps<typeof MuiButton>)}
    />
  );
}

type IconButtonProps = Omit<
  React.ComponentProps<"button">,
  "aria-label" | "aria-labelledby" | "children"
> &
  AccessibleLabelProps &
  Omit<VariantProps<typeof buttonVariants>, "size"> & {
    children: React.ReactNode;
    size?: "icon" | "icon-sm" | "icon-lg";
  };

function IconButton({
  className,
  variant = "default",
  size = "icon",
  ...props
}: IconButtonProps) {
  return (
    <Button
      className={className}
      variant={variant}
      size={size}
      {...props}
    />
  );
}

export { Button, IconButton, buttonVariants };
