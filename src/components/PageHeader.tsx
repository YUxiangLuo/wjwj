import * as React from "react";
import MuiBox from "@mui/material/Box";

import { cn } from "@/lib/utils";

type PageHeaderProps = React.HTMLAttributes<HTMLDivElement> & {
    as?: React.ElementType;
    border?: boolean;
};

function PageHeader({
    as: Component = "div",
    border = true,
    children,
    className,
    ...props
}: PageHeaderProps) {
    return (
        <MuiBox
            component={Component}
            data-slot="page-header"
            className={cn(
                "flex flex-row items-center justify-between gap-4 [&_h1]:font-semibold [&_h2]:font-semibold [&_[data-slot=card-title]]:font-semibold",
                border && "border-b border-outline-variant pb-4",
                className,
            )}
            {...props}
        >
            {children}
        </MuiBox>
    );
}

export { PageHeader };
