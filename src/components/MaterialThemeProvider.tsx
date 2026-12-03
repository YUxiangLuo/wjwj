import { StyledEngineProvider, ThemeProvider } from "@mui/material/styles";
import { createContext, useContext, type ReactNode } from "react";
import { getPortalMuiTheme, isPortalId, type PortalId } from "@/theme/mui-theme";

const MaterialThemePortalContext = createContext<PortalId | null>(null);

export interface MaterialThemeProviderProps {
    children: ReactNode;
    portal?: PortalId;
}

function detectDocumentPortal(): PortalId {
    if (typeof document !== "undefined") {
        const attr = document.documentElement?.getAttribute("data-portal");
        if (isPortalId(attr)) return attr;
    }
    return "student";
}

/**
 * Idempotent Material Design 3 theme + CSS cascade layer (`@layer mui`) provider.
 * Safe to mount at both SPA entrypoints (`student.tsx` / `teacher.tsx` / `admin.tsx`),
 * root App components (`StudentApp` / `TeacherApp` / `AdminApp`), and isolated test trees.
 * Automatically resolves Option B portal role identity from `portal` prop or `<html data-portal>`.
 * Intentionally omits global `CssBaseline` so `styles/theme.css` `@layer base` owns document resets.
 */
export function MaterialThemeProvider({ children, portal }: MaterialThemeProviderProps) {
    const mountedPortal = useContext(MaterialThemePortalContext);
    const resolvedPortal = portal ?? mountedPortal ?? detectDocumentPortal();

    if (mountedPortal !== null) {
        if (portal === undefined || mountedPortal === resolvedPortal) {
            return <>{children}</>;
        }
        return (
            <MaterialThemePortalContext.Provider value={resolvedPortal}>
                <ThemeProvider theme={getPortalMuiTheme(resolvedPortal)}>{children}</ThemeProvider>
            </MaterialThemePortalContext.Provider>
        );
    }

    return (
        <MaterialThemePortalContext.Provider value={resolvedPortal}>
            <StyledEngineProvider enableCssLayer>
                <ThemeProvider theme={getPortalMuiTheme(resolvedPortal)}>{children}</ThemeProvider>
            </StyledEngineProvider>
        </MaterialThemePortalContext.Provider>
    );
}
