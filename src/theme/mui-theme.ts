import { createTheme, type Theme } from "@mui/material/styles";

export type PortalId = "student" | "teacher" | "admin";

/**
 * Google Material Design 3 Productivity Light theme tokens (Student / default portal).
 * Synchronized 1:1 with `:root` in `styles/theme.css` (light-only, desktop >= 1024x768).
 */
export const MD3_LIGHT_TOKENS = {
    surfaceContainerLowest: "#ffffff",
    surfaceContainerLow: "#f5f7fb",
    surface: "#eff3f9",
    surfaceContainer: "#e8eef6",
    surfaceContainerHigh: "#dfe7f2",
    surfaceContainerHighest: "#d5dfec",
    outlineVariant: "#cdd7e4",
    outline: "#6c737d",
    background: "#eff3f9",
    foreground: "#1b1f24",
    card: "#ffffff",
    cardForeground: "#1b1f24",
    popover: "#ffffff",
    popoverForeground: "#1b1f24",
    muted: "#e8eef6",
    mutedForeground: "#3e444c",
    secondary: "#dfe7f2",
    secondaryForeground: "#1b1f24",
    border: "#cdd7e4",
    input: "#6c737d",
    ring: "#0b57d0",
    primary: "#0b57d0",
    primaryHover: "#0842a0",
    primaryActive: "#062e6f",
    primaryForeground: "#ffffff",
    primaryMuted: "#edf2fc",
    primaryBorder: "#a8c7fa",
    primaryContainer: "#d3e3fd",
    primaryContainerForeground: "#041e49",
    accent: "#c2e7ff",
    accentHover: "#a8dafc",
    accentForeground: "#001d35",
    tertiary: "#006a71",
    tertiaryHover: "#004f55",
    tertiaryForeground: "#ffffff",
    tertiaryMuted: "#e0f4f5",
    tertiaryContainer: "#bcebf0",
    tertiaryContainerForeground: "#002022",
    tertiaryBorder: "#9bd8dc",
    success: "#146c2e",
    successHover: "#0f5223",
    successForeground: "#ffffff",
    successMuted: "#e4f4e8",
    successBorder: "#a8dab5",
    warning: "#8c4a00",
    warningHover: "#6e3900",
    warningForeground: "#ffffff",
    warningMuted: "#fef3d6",
    warningBorder: "#f5cc7a",
    destructive: "#b3261e",
    destructiveHover: "#8c1d18",
    destructiveForeground: "#ffffff",
    destructiveMuted: "#fce8e6",
    destructiveBorder: "#f2b8b5",
    info: "#00639b",
    infoHover: "#004a77",
    infoForeground: "#ffffff",
    infoMuted: "#e2f2ff",
    infoBorder: "#99d0fa",
    auxiliary: "#65558f",
    auxiliaryHover: "#4f378b",
    auxiliaryForeground: "#ffffff",
    auxiliaryStrong: "#4f378b",
    auxiliaryMuted: "#f2ebfa",
    auxiliaryBorder: "#d0bcff",
    navigation: "#e8eef6",
    navigationForeground: "#1b1f24",
    navigationMuted: "#3e444c",
    navigationHover: "#dce5f2",
    navigationHoverForeground: "#1b1f24",
    navigationActive: "#d3e3fd",
    navigationActiveForeground: "#041e49",
    navigationBorder: "#cdd7e4",
} as const;

export type Md3PortalTokens = {
    readonly [K in keyof typeof MD3_LIGHT_TOKENS]: string;
};

/**
 * Option B Three-Portal Role Identities synchronized 1:1 with `:root`,
 * `:root[data-portal="teacher"]`, and `:root[data-portal="admin"]` in `styles/theme.css`.
 */
export const MD3_PORTAL_TOKENS: Record<PortalId, Md3PortalTokens> = {
    student: MD3_LIGHT_TOKENS,
    teacher: {
        ...MD3_LIGHT_TOKENS,
        primary: "#006a71",
        primaryHover: "#004f55",
        primaryActive: "#003a3f",
        primaryMuted: "#e6f4f5",
        primaryBorder: "#8fd2d6",
        primaryContainer: "#c5ecee",
        primaryContainerForeground: "#002022",
        accent: "#c5ecee",
        accentHover: "#a9e1e4",
        accentForeground: "#002022",
        ring: "#006a71",
        navigationActive: "#c5ecee",
        navigationActiveForeground: "#002022",
        tertiary: "#0b57d0",
        tertiaryHover: "#0842a0",
        tertiaryMuted: "#edf2fc",
        tertiaryContainer: "#d3e3fd",
        tertiaryContainerForeground: "#041e49",
        tertiaryBorder: "#a8c7fa",
    },
    admin: {
        ...MD3_LIGHT_TOKENS,
        primary: "#523a8f",
        primaryHover: "#3f2a75",
        primaryActive: "#2f1e5b",
        primaryMuted: "#f2ecfc",
        primaryBorder: "#cab8f0",
        primaryContainer: "#e5d9ff",
        primaryContainerForeground: "#1e0b4d",
        accent: "#e5d9ff",
        accentHover: "#d5c2fd",
        accentForeground: "#1e0b4d",
        ring: "#523a8f",
        navigationActive: "#e5d9ff",
        navigationActiveForeground: "#1e0b4d",
        tertiary: "#006a71",
        tertiaryHover: "#004f55",
        tertiaryMuted: "#e0f4f5",
        tertiaryContainer: "#bcebf0",
        tertiaryContainerForeground: "#002022",
        tertiaryBorder: "#9bd8dc",
    },
};

export const MD3_FONT_FAMILY =
    '"Roboto", "Noto Sans SC", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "WenQuanYi Micro Hei", sans-serif';

export function isPortalId(value: string | null | undefined): value is PortalId {
    return value === "student" || value === "teacher" || value === "admin";
}

export function createPortalMuiTheme(portal: PortalId = "student"): Theme {
    const tokens = MD3_PORTAL_TOKENS[portal];
    return createTheme({
        palette: {
            mode: "light",
            primary: {
                main: tokens.primary,
                dark: tokens.primaryHover,
                light: tokens.primaryMuted,
                contrastText: tokens.primaryForeground,
            },
            secondary: {
                main: tokens.tertiary,
                dark: tokens.tertiaryHover,
                light: tokens.accent,
                contrastText: tokens.tertiaryForeground,
            },
            error: {
                main: tokens.destructive,
                dark: tokens.destructiveHover,
                light: tokens.destructiveMuted,
                contrastText: tokens.destructiveForeground,
            },
            warning: {
                main: tokens.warning,
                dark: tokens.warningHover,
                light: tokens.warningMuted,
                contrastText: tokens.warningForeground,
            },
            info: {
                main: tokens.info,
                dark: tokens.infoHover,
                light: tokens.infoMuted,
                contrastText: tokens.infoForeground,
            },
            success: {
                main: tokens.success,
                dark: tokens.successHover,
                light: tokens.successMuted,
                contrastText: tokens.successForeground,
            },
            background: {
                default: tokens.background,
                paper: tokens.card,
            },
            text: {
                primary: tokens.foreground,
                secondary: tokens.mutedForeground,
                disabled: tokens.input,
            },
            divider: tokens.border,
        },
        shape: {
            borderRadius: 8,
        },
        typography: {
            fontFamily: MD3_FONT_FAMILY,
            fontSize: 14,
            button: {
                textTransform: "none",
                fontWeight: 500,
                fontSize: "0.9375rem",
                lineHeight: "1.375rem",
            },
        },
        components: {
            MuiButtonBase: {
                defaultProps: {
                    disableRipple: true,
                },
            },
            MuiButton: {
                defaultProps: {
                    disableElevation: true,
                    disableRipple: true,
                },
                styleOverrides: {
                    root: {
                        borderRadius: 9999,
                        textTransform: "none",
                        fontWeight: 500,
                        boxShadow: "none",
                        "&.Mui-disabled": {
                            opacity: 1,
                        },
                    },
                },
            },
            MuiChip: {
                styleOverrides: {
                    root: {
                        borderRadius: 8,
                        fontWeight: 500,
                        "&.Mui-disabled": {
                            opacity: 1,
                        },
                    },
                },
            },
            MuiPaper: {
                defaultProps: {
                    elevation: 0,
                },
                styleOverrides: {
                    root: {
                        backgroundImage: "none",
                    },
                },
            },
            MuiModal: {
                defaultProps: {
                    closeAfterTransition: false,
                },
            },
            MuiDialog: {
                defaultProps: {
                    transitionDuration: 0,
                },
                styleOverrides: {
                    paper: {
                        borderRadius: 24,
                        backgroundImage: "none",
                    },
                },
            },
            MuiPopover: {
                defaultProps: {
                    transitionDuration: 0,
                },
                styleOverrides: {
                    paper: {
                        borderRadius: 12,
                        backgroundImage: "none",
                    },
                },
            },
            MuiMenu: {
                defaultProps: {
                    transitionDuration: 0,
                },
                styleOverrides: {
                    paper: {
                        borderRadius: 12,
                        backgroundImage: "none",
                    },
                },
            },
            MuiMenuItem: {
                styleOverrides: {
                    root: {
                        "&.Mui-disabled": {
                            opacity: 1,
                        },
                    },
                },
            },
            MuiSwitch: {
                styleOverrides: {
                    input: {
                        left: 0,
                        width: "100%",
                    },
                },
            },
            MuiTabs: {
                styleOverrides: {
                    indicator: {
                        height: 3,
                        borderTopLeftRadius: 3,
                        borderTopRightRadius: 3,
                        backgroundColor: "var(--primary)",
                    },
                },
            },
            MuiTab: {
                defaultProps: {
                    disableRipple: true,
                },
                styleOverrides: {
                    root: {
                        textTransform: "none",
                        fontWeight: 500,
                        minHeight: 40,
                        opacity: 1,
                        flexDirection: "row",
                        maxWidth: "none",
                        overflow: "visible",
                        "&.Mui-disabled": {
                            opacity: 1,
                        },
                    },
                },
            },
            MuiDrawer: {
                styleOverrides: {
                    paper: {
                        zIndex: 20,
                        backgroundColor: "var(--navigation)",
                        color: "var(--navigation-foreground)",
                        borderColor: "var(--navigation-border)",
                        backgroundImage: "none",
                    },
                },
            },
            MuiAppBar: {
                defaultProps: {
                    elevation: 0,
                    color: "inherit",
                },
                styleOverrides: {
                    root: {
                        backgroundColor: "var(--card)",
                        color: "var(--foreground)",
                        backgroundImage: "none",
                    },
                },
            },
        },
    });
}

const PORTAL_MUI_THEMES: Record<PortalId, Theme> = {
    student: createPortalMuiTheme("student"),
    teacher: createPortalMuiTheme("teacher"),
    admin: createPortalMuiTheme("admin"),
};

export function getPortalMuiTheme(portal: PortalId = "student"): Theme {
    return PORTAL_MUI_THEMES[portal];
}

export const muiTheme = PORTAL_MUI_THEMES.student;
