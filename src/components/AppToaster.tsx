import { Toaster } from "sonner";

export function AppToaster() {
    return (
        <Toaster
            richColors
            closeButton
            duration={4000}
            position="top-center"
            offset={{ top: 12 }}
            toastOptions={{
                classNames: {
                    toast: "!rounded-overlay !border-outline-variant !bg-surface-container-lowest !text-foreground !shadow-floating",
                    title: "!text-label !font-medium !text-current",
                    description: "!text-meta !text-current",
                    closeButton: "!border-outline-variant !bg-surface-container-lowest !text-muted-foreground hover:!bg-muted hover:!text-foreground",
                    success: "!border-success-border !bg-success-muted !text-success",
                    error: "!border-destructive-border !bg-destructive-muted !text-destructive",
                    warning: "!border-warning-border !bg-warning-muted !text-warning",
                    info: "!border-info-border !bg-info-muted !text-info",
                    actionButton: "!bg-primary !text-primary-foreground",
                    cancelButton: "!bg-secondary !text-secondary-foreground",
                },
            }}
        />
    );
}
