const PALETTE_COLORS = [
    "slate",
    "gray",
    "zinc",
    "neutral",
    "stone",
    "red",
    "orange",
    "amber",
    "yellow",
    "lime",
    "green",
    "emerald",
    "teal",
    "cyan",
    "sky",
    "blue",
    "indigo",
    "violet",
    "purple",
    "fuchsia",
    "pink",
    "rose",
] as const;

const COLOR_UTILITY_PREFIXES = [
    "bg",
    "text",
    "border",
    "ring",
    "from",
    "to",
    "via",
    "shadow",
    "fill",
    "stroke",
    "divide",
    "scrollbar-thumb",
    "ring-offset",
    "outline",
    "decoration",
    "caret",
    "accent",
    "placeholder",
] as const;

const STATIC_COLORS = ["white", "black"] as const;
const SEMANTIC_INTENT_COLORS = ["primary", "tertiary", "success", "warning", "info", "destructive", "auxiliary"] as const;
export const PORTAL_SCOPES = ["student", "teacher", "admin"] as const;
export type PortalScope = (typeof PORTAL_SCOPES)[number];

const MAX_HARDCODED_COLOR_CLASSES = 0;
const MAX_DARK_CLASSES = 0;
const MAX_SAME_INTENT_FILLED_CLASSES = 0;
const MAX_SAME_INTENT_SOLID_HOVER_CLASSES = 0;
const MAX_SEMANTIC_ALPHA_TEXT_CLASSES = 0;
const MAX_SEMANTIC_ALPHA_CLASSES = 0;
const MAX_RESPONSIVE_VIEWPORT_CLASSES = 0;
const MAX_DECORATIVE_EFFECT_CLASSES = 0;
const MAX_LEGACY_TYPOGRAPHY_CLASSES = 0;

const palettePattern = PALETTE_COLORS.join("|");
const prefixPattern = COLOR_UTILITY_PREFIXES
    .map((prefix) => prefix === "border" ? "border(?:-[trblxyse])?" : prefix)
    .join("|");
const staticColorPattern = STATIC_COLORS.join("|");
const semanticIntentPattern = SEMANTIC_INTENT_COLORS.join("|");
const hardcodedColorClassPattern = new RegExp(
    `(?<![\\w-])(?:${prefixPattern})-(?:(?:${palettePattern})-[0-9]+|${staticColorPattern})(?:/[0-9]+)?(?![\\w-])`,
    "g"
);
// The project is light-only: any dark: variant is dead code.
const darkClassPattern = /(?<![\w-])dark:(?=\S)/g;
const sameIntentFilledClassPattern = new RegExp(
    `bg-(${semanticIntentPattern})(?![-/\\w])(?=[^\"\`\\n]*text-\\1(?!-foreground))`,
    "g"
);
const sameIntentSolidHoverClassPattern = new RegExp(
    `bg-(${semanticIntentPattern})(?![-/\\w])(?=[^\"\`\\n]*hover:bg-\\1(?![-/\\w]))`,
    "g"
);
const semanticAlphaTextClassPattern = new RegExp(`text-(?:${semanticIntentPattern})/[0-9]+`, "g");
const semanticColorRolePattern = [
    "background",
    "foreground",
    "surface(?:-container(?:-(?:lowest|low|default|high|highest))?)?",
    "outline(?:-variant)?",
    "card(?:-foreground)?",
    "popover(?:-foreground)?",
    "primary(?:-(?:hover|active|foreground|muted|container|container-foreground|border))?",
    "secondary(?:-foreground)?",
    "muted(?:-foreground)?",
    "accent(?:-(?:hover|foreground))?",
    "tertiary(?:-(?:hover|foreground|muted|container|container-foreground|border))?",
    "destructive(?:-(?:hover|foreground|muted|border))?",
    "success(?:-(?:hover|foreground|muted|border))?",
    "warning(?:-(?:hover|foreground|muted|border))?",
    "info(?:-(?:hover|foreground|muted|border))?",
    "auxiliary(?:-(?:hover|foreground|strong|muted|border))?",
    "navigation(?:-(?:foreground|muted|hover|hover-foreground|active|active-foreground|border))?",
    "heatmap-(?:low|moderate|high|maximum)",
    "border",
    "input",
    "ring",
    "overlay",
].join("|");
const semanticAlphaClassPattern = new RegExp(
    `(?<![\\w-])(?:${prefixPattern})-(?:${semanticColorRolePattern})/[0-9]+(?![\\w-])`,
    "g",
);
const responsiveViewportClassPattern = /(?<![\w-])(?:sm|md|lg|xl|2xl|(?:min|max)-(?:sm|md|lg|xl|2xl)|(?:min|max)-\[[^\]]+\]|@(?:sm|md|lg|xl|2xl)(?:\/[\w-]+)?|@\[[^\]]+\]|portrait|landscape|(?:any-)?pointer-(?:fine|coarse)):(?=\S)/g;
const rawRadiusClassPattern = /(?<![\w-])(?:rounded|rounded-(?:xs|sm|md|lg|xl|2xl|3xl|full|\[[^\]]+\])|rounded-(?:t|r|b|l|s|e|tl|tr|br|bl|ss|se|es|ee)(?:-(?:xs|sm|md|lg|xl|2xl|3xl|full|\[[^\]]+\]))?)(?![\w-])/g;
const rawShadowClassPattern = /(?<![\w-])(?:shadow(?=[\s"'`])|shadow-(?:2xs|xs|sm|md|lg|xl|2xl|inner|\[[^\]]+\]))(?![\w-])/g;
const legacyTypographyClassPattern = /(?<![\w-])text-(?:2xs|xs|sm|base|lg|xl|[2-9]xl|\[(?:[0-9.]+(?:px|rem|em))\])(?![\w-])/g;
const decorativeEffectClassPattern = /(?<![\w-])(?:bg-(?:gradient|linear|radial|conic)(?:-[^\s"'`]+)?|bg-\[(?:radial|linear|conic)-gradient[^\]]*\]|(?:backdrop-)?blur(?:-[^\s"'`]+)?|(?:hover|group-hover|active):(?:scale|translate)-[^\s"'`]+|(?:disabled|data-\[disabled\]|peer-disabled|group-data-\[disabled=true\]):opacity-[^\s"'`]+|transition-all)(?![\w-])/g;
const legacyColoredShadowClassPattern = /(?<![\w-])shadow-(?:primary|tertiary|success|warning|info|destructive|auxiliary)(?:\/[0-9]+)?(?![\w-])/g;
const MAX_LEGACY_RADIUS_CLASSES = 0;
const MAX_LEGACY_SHADOW_CLASSES = 0;
const MAX_LEGACY_COLORED_SHADOW_CLASSES = 0;
const DESIGN_SYSTEM_FILES = new Set([
    "src/components/AuthLoginScreen.tsx",
    "src/components/DatetimePicker24.tsx",
    "src/components/IconTile.tsx",
    "src/components/KpiStatCard.tsx",
    "src/components/MaterialThemeProvider.tsx",
    "src/components/PageHeader.tsx",
    "src/components/SkipLink.tsx",
    "src/components/StatusBadge.tsx",
    "src/components/WorkspaceShell.tsx",
    "src/components/WorkspaceSidebar.tsx",
]);

type FileStats = {
    path: string;
    hardcodedColorClasses: number;
    darkClasses: number;
    sameIntentFilledClasses: number;
    sameIntentSolidHoverClasses: number;
    semanticAlphaTextClasses: number;
    semanticAlphaClasses: number;
    responsiveViewportClasses: number;
    decorativeEffectClasses: number;
    nonSemanticRadiusClasses: number;
    nonSemanticShadowClasses: number;
    legacyRadiusClasses: number;
    legacyShadowClasses: number;
    legacyColoredShadowClasses: number;
    legacyTypographyClasses: number;
};

async function listSourceFiles() {
    const glob = new Bun.Glob("src/**/*.{ts,tsx,js,jsx,html}");
    const files: string[] = [];
    for await (const path of glob.scan({ cwd: ".", onlyFiles: true })) files.push(path);
    return files.sort();
}

export function countMatches(text: string, pattern: RegExp) {
    return text.match(pattern)?.length ?? 0;
}

export function countHardcodedPaletteClasses(text: string) {
    return countMatches(text, hardcodedColorClassPattern);
}

export function countResponsiveViewportClasses(text: string) {
    return countMatches(text, responsiveViewportClassPattern);
}

export function countNonSemanticRadiusClasses(text: string) {
    return countMatches(text, rawRadiusClassPattern);
}

export function countNonSemanticShadowClasses(text: string) {
    return countMatches(text, rawShadowClassPattern);
}

export function countLegacyRadiusClasses(text: string) {
    return countMatches(text, rawRadiusClassPattern);
}

export function countLegacyShadowClasses(text: string) {
    return countMatches(text, rawShadowClassPattern);
}

export function countLegacyTypographyClasses(text: string) {
    return countMatches(text, legacyTypographyClassPattern);
}

export function countSemanticAlphaClasses(text: string) {
    return countMatches(text, semanticAlphaClassPattern);
}

export function countDecorativeEffectClasses(text: string) {
    return countMatches(text, decorativeEffectClassPattern);
}

function relativeLuminance(hex: string) {
    const channels = hex.slice(1).match(/.{2}/g)?.map((value) => Number.parseInt(value, 16) / 255) ?? [];
    const [red = 0, green = 0, blue = 0] = channels.map((value) =>
        value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
    );
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function contrastRatio(foreground: string, background: string) {
    const lighter = Math.max(relativeLuminance(foreground), relativeLuminance(background));
    const darker = Math.min(relativeLuminance(foreground), relativeLuminance(background));
    return (lighter + 0.05) / (darker + 0.05);
}

function parseHexDeclarations(block: string) {
    const tokens: Record<string, string> = {};
    for (const match of block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6});/gi)) {
        const name = match[1];
        const value = match[2];
        if (name && value) tokens[name] = value.toLowerCase();
    }
    return tokens;
}

function readThemeBlock(themeCss: string, selector: string) {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = themeCss.match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`));
    return match?.[1] ?? null;
}

export function hasPortalThemeBlock(themeCss: string, portal: Exclude<PortalScope, "student">) {
    return readThemeBlock(themeCss, `:root[data-portal="${portal}"]`) !== null;
}

export function readThemePalette(themeCss: string, portal: PortalScope = "student"): Record<string, string> {
    const rootBlock = readThemeBlock(themeCss, ":root");
    const baseTokens = rootBlock ? parseHexDeclarations(rootBlock) : parseHexDeclarations(themeCss);
    const portalBlock = readThemeBlock(themeCss, `:root[data-portal="${portal}"]`);
    if (!portalBlock) return baseTokens;
    return {
        ...baseTokens,
        ...parseHexDeclarations(portalBlock),
    };
}

export function readThemeHex(themeCss: string, token: string, portal: PortalScope = "student") {
    return readThemePalette(themeCss, portal)[token] ?? null;
}

export const THEME_CONTRAST_CONTRACTS: ReadonlyArray<readonly [string, string, string, number]> = [
    ["foreground on background", "foreground", "background", 4.5],
    ["foreground on card", "foreground", "card", 4.5],
    ["foreground on surface-container-low", "foreground", "surface-container-low", 4.5],
    ["foreground on surface-container", "foreground", "surface-container", 4.5],
    ["foreground on surface-container-high", "foreground", "surface-container-high", 4.5],
    ["foreground on surface-container-highest", "foreground", "surface-container-highest", 4.5],
    ["muted foreground on background", "muted-foreground", "background", 8],
    ["muted foreground on card", "muted-foreground", "card", 8],
    ["muted foreground on surface-container", "muted-foreground", "surface-container", 7],
    ["muted foreground on surface-container-high", "muted-foreground", "surface-container-high", 7],
    ["primary foreground on primary", "primary-foreground", "primary", 4.5],
    ["primary on primary muted", "primary", "primary-muted", 4.5],
    ["primary on card", "primary", "card", 4.5],
    ["primary container foreground on primary container", "primary-container-foreground", "primary-container", 7],
    ["accent foreground on accent", "accent-foreground", "accent", 7],
    ["tertiary foreground on tertiary", "tertiary-foreground", "tertiary", 4.5],
    ["tertiary on tertiary muted", "tertiary", "tertiary-muted", 4.5],
    ["tertiary container foreground on tertiary container", "tertiary-container-foreground", "tertiary-container", 7],
    ["navigation foreground on navigation", "navigation-foreground", "navigation", 4.5],
    ["navigation muted on navigation", "navigation-muted", "navigation", 8],
    ["navigation active foreground on navigation active", "navigation-active-foreground", "navigation-active", 7],
    ["success foreground on success", "success-foreground", "success", 4.5],
    ["success on success muted", "success", "success-muted", 4.5],
    ["warning foreground on warning", "warning-foreground", "warning", 4.5],
    ["warning on warning muted", "warning", "warning-muted", 4.5],
    ["info foreground on info", "info-foreground", "info", 4.5],
    ["info on info muted", "info", "info-muted", 4.5],
    ["destructive foreground on destructive", "destructive-foreground", "destructive", 4.5],
    ["destructive on destructive muted", "destructive", "destructive-muted", 4.5],
    ["auxiliary foreground on auxiliary", "auxiliary-foreground", "auxiliary", 4.5],
    ["auxiliary on auxiliary muted", "auxiliary", "auxiliary-muted", 4.5],
    ["foreground on heatmap low", "foreground", "heatmap-low", 4.5],
    ["foreground on heatmap moderate", "foreground", "heatmap-moderate", 4.5],
    ["foreground on heatmap high", "foreground", "heatmap-high", 4.5],
    ["foreground on heatmap maximum", "foreground", "heatmap-maximum", 4.5],
    ["input boundary on card", "input", "card", 4.5],
    ["task-tone-1-accent on task-tone-1-muted", "task-tone-1-accent", "task-tone-1-muted", 4.5],
    ["task-tone-1-accent on card", "task-tone-1-accent", "card", 4.5],
    ["foreground on task-tone-1-muted", "foreground", "task-tone-1-muted", 10],
    ["task-tone-2-accent on task-tone-2-muted", "task-tone-2-accent", "task-tone-2-muted", 4.5],
    ["task-tone-2-accent on card", "task-tone-2-accent", "card", 4.5],
    ["foreground on task-tone-2-muted", "foreground", "task-tone-2-muted", 10],
    ["task-tone-3-accent on task-tone-3-muted", "task-tone-3-accent", "task-tone-3-muted", 4.5],
    ["task-tone-3-accent on card", "task-tone-3-accent", "card", 4.5],
    ["foreground on task-tone-3-muted", "foreground", "task-tone-3-muted", 10],
    ["task-tone-4-accent on task-tone-4-muted", "task-tone-4-accent", "task-tone-4-muted", 4.5],
    ["task-tone-4-accent on card", "task-tone-4-accent", "card", 4.5],
    ["foreground on task-tone-4-muted", "foreground", "task-tone-4-muted", 10],
    ["task-tone-5-accent on task-tone-5-muted", "task-tone-5-accent", "task-tone-5-muted", 4.5],
    ["task-tone-5-accent on card", "task-tone-5-accent", "card", 4.5],
    ["foreground on task-tone-5-muted", "foreground", "task-tone-5-muted", 10],
    ["task-tone-6-accent on task-tone-6-muted", "task-tone-6-accent", "task-tone-6-muted", 4.5],
    ["task-tone-6-accent on card", "task-tone-6-accent", "card", 4.5],
    ["foreground on task-tone-6-muted", "foreground", "task-tone-6-muted", 10],
];

export function countLegacyColoredShadowClasses(text: string) {
    return countMatches(text, legacyColoredShadowClassPattern);
}

function isMaintainedDesignSystemFile(path: string) {
    return path.startsWith("src/components/ui/") || DESIGN_SYSTEM_FILES.has(path);
}

function isRuntimeSourceFile(path: string) {
    return !path.includes(".test.") && !path.startsWith("src/test-utils/");
}

function quotedEnd(text: string, start: number) {
    const quote = text[start];
    for (let index = start + 1; index < text.length; index += 1) {
        if (text[index] === "\\") {
            index += 1;
            continue;
        }
        if (text[index] === quote) return index;
    }
    return text.length - 1;
}

function balancedBraceEnd(text: string, start: number) {
    let depth = 0;
    for (let index = start; index < text.length; index += 1) {
        const character = text[index];
        if (character === '"' || character === "'" || character === "`") {
            index = quotedEnd(text, index);
            continue;
        }
        if (character === "{") depth += 1;
        if (character === "}" && --depth === 0) return index;
    }
    return text.length - 1;
}

function tagEnd(text: string, start: number) {
    let braceDepth = 0;
    for (let index = start + 1; index < text.length; index += 1) {
        const character = text[index];
        if (character === '"' || character === "'" || character === "`") {
            index = quotedEnd(text, index);
            continue;
        }
        if (character === "{") braceDepth += 1;
        if (character === "}") braceDepth = Math.max(0, braceDepth - 1);
        if (character === ">" && braceDepth === 0) return index;
    }
    return -1;
}

function stringFragments(text: string) {
    const fragments: Array<{ text: string; start: number }> = [];
    for (let index = 0; index < text.length; index += 1) {
        const character = text[index];
        if (character !== '"' && character !== "'" && character !== "`") continue;
        const end = quotedEnd(text, index);
        fragments.push({ text: text.slice(index + 1, end), start: index });
        index = end;
    }
    return fragments;
}

type StaticClassGroup = {
    states: string[][];
};

function conditionalOperatorIndex(text: string) {
    for (let index = 0; index < text.length; index += 1) {
        const character = text[index];
        if (character === '"' || character === "'" || character === "`") {
            index = quotedEnd(text, index);
            continue;
        }
        if (
            character === "?"
            && text[index + 1] !== "."
            && text[index + 1] !== "?"
            && text[index - 1] !== "?"
        ) {
            return index;
        }
    }
    return -1;
}

function tokensForFragments(fragments: string[]) {
    return fragments.flatMap((fragment) => fragment.split(/\s+/)).filter(Boolean);
}

function classExpressionStates(expression: string) {
    const fragments = stringFragments(expression);
    const conditionalIndex = conditionalOperatorIndex(expression);
    if (conditionalIndex < 0) {
        return [tokensForFragments(fragments.map((fragment) => fragment.text))];
    }

    const commonFragments = fragments
        .filter((fragment) => fragment.start < conditionalIndex)
        .map((fragment) => fragment.text);
    const branchFragments = fragments.filter((fragment) => fragment.start > conditionalIndex);
    if (branchFragments.length === 0) return [tokensForFragments(commonFragments)];

    return branchFragments.map((branch) =>
        tokensForFragments([...commonFragments, branch.text])
    );
}

function classGroupsForTag(tag: string) {
    const groups: StaticClassGroup[] = [];
    const attributePattern = /\bclass(?:Name)?\s*=/g;

    while (attributePattern.exec(tag)) {
        let valueStart = attributePattern.lastIndex;
        while (/\s/.test(tag[valueStart] ?? "")) valueStart += 1;
        const firstCharacter = tag[valueStart];

        if (firstCharacter === '"' || firstCharacter === "'") {
            const end = quotedEnd(tag, valueStart);
            groups.push({ states: [tokensForFragments([tag.slice(valueStart + 1, end)])] });
            attributePattern.lastIndex = end + 1;
            continue;
        }

        if (firstCharacter === "{") {
            const end = balancedBraceEnd(tag, valueStart);
            const expression = tag.slice(valueStart + 1, end);
            groups.push({ states: classExpressionStates(expression) });
            attributePattern.lastIndex = end + 1;
        }
    }

    return groups;
}

function classStatesForTag(tag: string) {
    const states = classGroupsForTag(tag).flatMap((group) => group.states);
    return states.length > 0 ? states : [[]];
}

function utilityName(token: string) {
    const variantSeparator = token.lastIndexOf(":");
    return token.slice(variantSeparator + 1).replace(/^!/, "").replace(/!$/, "");
}

function relevantUtilityName(token: string, baseOnly: boolean) {
    if (baseOnly && token.includes(":")) return null;
    return utilityName(token);
}

function solidSemanticBackgrounds(tokens: string[], baseOnly = false) {
    const intents = new Set<string>();
    for (const token of tokens) {
        const utility = relevantUtilityName(token, baseOnly);
        const match = utility?.match(new RegExp(`^bg-(${semanticIntentPattern})$`));
        if (match?.[1]) intents.add(match[1]);
    }
    return intents;
}

function semanticTextIntents(tokens: string[], baseOnly = false) {
    const intents = new Set<string>();
    for (const token of tokens) {
        const utility = relevantUtilityName(token, baseOnly);
        const match = utility?.match(new RegExp(`^text-(${semanticIntentPattern})$`));
        if (match?.[1]) intents.add(match[1]);
    }
    return intents;
}

function establishesBackgroundSurface(tokens: string[], baseOnly = false) {
    return tokens.some((token) => {
        const utility = relevantUtilityName(token, baseOnly);
        if (!utility) return false;
        return utility.startsWith("bg-") && utility !== "bg-transparent";
    });
}

function hasSameIntentPair(tokens: string[]) {
    const backgrounds = solidSemanticBackgrounds(tokens);
    return [...semanticTextIntents(tokens)].some((intent) => backgrounds.has(intent));
}

function commonBackgrounds(backgroundStates: ReadonlySet<string>[]) {
    const [first, ...rest] = backgroundStates;
    if (!first) return new Set<string>();
    return new Set([...first].filter((intent) =>
        rest.every((backgrounds) => backgrounds.has(intent))
    ));
}

/**
 * Count static JSX/HTML elements whose text intent matches the nearest solid semantic
 * background. Unlike the original single-line regex, this follows nested JSX
 * children and stops inheritance when a child establishes its own surface.
 */
export function countJsxSameIntentPairs(path: string, text: string) {
    if (!/\.(?:[jt]sx|html)$/.test(path)) return 0;
    let count = 0;
    const stack: Array<{ name: string; backgrounds: ReadonlySet<string> }> = [];

    for (let start = text.indexOf("<"); start >= 0; start = text.indexOf("<", start + 1)) {
        const end = tagEnd(text, start);
        if (end < 0) break;

        const rawTag = text.slice(start, end + 1);
        const fragment = rawTag === "<>" || rawTag === "</>";
        const closing = rawTag.startsWith("</");
        const selfClosing = rawTag.endsWith("/>");
        const nameMatch = rawTag.match(/^<\/?([A-Za-z][\w.:-]*)/);
        const name = fragment ? "#fragment" : nameMatch?.[1];
        if (!name) continue;

        if (closing) {
            const matchingIndex = stack.findLastIndex((frame) => frame.name === name);
            if (matchingIndex >= 0) stack.length = matchingIndex;
            start = end;
            continue;
        }

        // Ignore TypeScript generic syntax such as <T>; real non-self-closing JSX
        // elements have a corresponding closing tag later in the source.
        if (!fragment && !selfClosing && !text.includes(`</${name}`, end + 1)) continue;

        const inheritedBackgrounds = stack.at(-1)?.backgrounds ?? new Set<string>();
        const backgroundStates: ReadonlySet<string>[] = [];
        let elementHasViolation = false;

        for (const tokens of classStatesForTag(rawTag)) {
            const ownBackgrounds = solidSemanticBackgrounds(tokens, true);
            const hasOwnBackground = establishesBackgroundSurface(tokens, true);
            const activeBackgrounds = hasOwnBackground
                ? ownBackgrounds
                : inheritedBackgrounds;
            backgroundStates.push(activeBackgrounds);

            if (hasSameIntentPair(tokens)) elementHasViolation = true;
            for (const intent of semanticTextIntents(tokens, true)) {
                if (activeBackgrounds.has(intent)) elementHasViolation = true;
            }
        }

        if (elementHasViolation) count += 1;
        const activeBackgrounds = commonBackgrounds(backgroundStates);
        if (!selfClosing) stack.push({ name, backgrounds: activeBackgrounds });
        start = end;
    }

    return count;
}

async function collectStats() {
    const files = await listSourceFiles();
    const stats: FileStats[] = [];

    for (const path of files) {
        const text = await Bun.file(path).text();
        const inlineSameIntentPairs = countMatches(text, sameIntentFilledClassPattern);
        const jsxSameIntentPairs = countJsxSameIntentPairs(path, text);
        stats.push({
            path,
            hardcodedColorClasses: countMatches(text, hardcodedColorClassPattern),
            darkClasses: countMatches(text, darkClassPattern),
            sameIntentFilledClasses: Math.max(inlineSameIntentPairs, jsxSameIntentPairs),
            sameIntentSolidHoverClasses: countMatches(text, sameIntentSolidHoverClassPattern),
            semanticAlphaTextClasses: countMatches(text, semanticAlphaTextClassPattern),
            semanticAlphaClasses: isRuntimeSourceFile(path)
                ? countSemanticAlphaClasses(text)
                : 0,
            responsiveViewportClasses: countMatches(text, responsiveViewportClassPattern),
            decorativeEffectClasses: isRuntimeSourceFile(path)
                ? countDecorativeEffectClasses(text)
                : 0,
            nonSemanticRadiusClasses: isMaintainedDesignSystemFile(path)
                ? countNonSemanticRadiusClasses(text)
                : 0,
            nonSemanticShadowClasses: isMaintainedDesignSystemFile(path)
                ? countNonSemanticShadowClasses(text)
                : 0,
            legacyRadiusClasses: isRuntimeSourceFile(path) && !isMaintainedDesignSystemFile(path)
                ? countLegacyRadiusClasses(text)
                : 0,
            legacyShadowClasses: isRuntimeSourceFile(path) && !isMaintainedDesignSystemFile(path)
                ? countLegacyShadowClasses(text)
                : 0,
            legacyColoredShadowClasses: isRuntimeSourceFile(path) && !isMaintainedDesignSystemFile(path)
                ? countLegacyColoredShadowClasses(text)
                : 0,
            legacyTypographyClasses: isRuntimeSourceFile(path)
                ? countLegacyTypographyClasses(text)
                : 0,
        });
    }

    return stats;
}

function topFiles(stats: FileStats[], key: keyof Omit<FileStats, "path">, limit = 10) {
    return stats
        .filter((item) => item[key] > 0)
        .sort((a, b) => b[key] - a[key])
        .slice(0, limit)
        .map((item) => `  ${item[key].toString().padStart(5)}  ${item.path}`)
        .join("\n");
}

async function main() {
    const stats = await collectStats();
    const hardcodedColorClasses = stats.reduce((sum, item) => sum + item.hardcodedColorClasses, 0);
    const darkClasses = stats.reduce((sum, item) => sum + item.darkClasses, 0);
    const sameIntentFilledClasses = stats.reduce((sum, item) => sum + item.sameIntentFilledClasses, 0);
    const sameIntentSolidHoverClasses = stats.reduce((sum, item) => sum + item.sameIntentSolidHoverClasses, 0);
    const semanticAlphaTextClasses = stats.reduce((sum, item) => sum + item.semanticAlphaTextClasses, 0);
    const semanticAlphaClasses = stats.reduce((sum, item) => sum + item.semanticAlphaClasses, 0);
    const responsiveViewportClasses = stats.reduce((sum, item) => sum + item.responsiveViewportClasses, 0);
    const decorativeEffectClasses = stats.reduce((sum, item) => sum + item.decorativeEffectClasses, 0);
    const nonSemanticRadiusClasses = stats.reduce((sum, item) => sum + item.nonSemanticRadiusClasses, 0);
    const nonSemanticShadowClasses = stats.reduce((sum, item) => sum + item.nonSemanticShadowClasses, 0);
    const legacyRadiusClasses = stats.reduce((sum, item) => sum + item.legacyRadiusClasses, 0);
    const legacyShadowClasses = stats.reduce((sum, item) => sum + item.legacyShadowClasses, 0);
    const legacyColoredShadowClasses = stats.reduce((sum, item) => sum + item.legacyColoredShadowClasses, 0);
    const legacyTypographyClasses = stats.reduce((sum, item) => sum + item.legacyTypographyClasses, 0);
    const uiHardcodedColorClasses = stats
        .filter((item) => item.path.startsWith("src/components/ui/"))
        .reduce((sum, item) => sum + item.hardcodedColorClasses, 0);

    const themeCss = await Bun.file("styles/theme.css").text();
    const failures: string[] = [];

    for (const portal of ["teacher", "admin"] as const) {
        if (!hasPortalThemeBlock(themeCss, portal)) {
            failures.push(`styles/theme.css is missing :root[data-portal="${portal}"] role identity overrides.`);
        }
    }

    let passedContrastContracts = 0;
    const totalContrastContracts = PORTAL_SCOPES.length * THEME_CONTRAST_CONTRACTS.length;
    for (const portal of PORTAL_SCOPES) {
        const palette = readThemePalette(themeCss, portal);
        for (const [label, foregroundToken, backgroundToken, minimum] of THEME_CONTRAST_CONTRACTS) {
            const foreground = palette[foregroundToken];
            const background = palette[backgroundToken];
            if (!foreground || !background) {
                failures.push(`[${portal}] Missing hex theme token for ${label}.`);
                continue;
            }
            const ratio = contrastRatio(foreground, background);
            if (ratio < minimum) {
                failures.push(`[${portal}] ${label} contrast is ${ratio.toFixed(2)}:1; minimum is ${minimum}:1.`);
                continue;
            }
            passedContrastContracts += 1;
        }
    }

    if (
        themeCss.includes("source(none)")
        || !themeCss.includes("@layer theme, base, mui, components, utilities;")
        || !themeCss.includes('@import "tailwindcss";')
        || !themeCss.includes('@source not "../*.md";')
        || !themeCss.includes('@source not "../**/*.md";')
        || !themeCss.includes('@source not "../scripts";')
        || !themeCss.includes('@source not "../src/**/*.test.ts";')
        || !themeCss.includes('@source not "../src/**/*.test.tsx";')
        || !themeCss.includes('@source not "../src/test-utils";')
    ) {
        failures.push(
            "styles/theme.css must declare @layer theme, base, mui, components, utilities, use the Bun-compatible Tailwind import, and exclude non-runtime markdown and script sources.",
        );
    }

    if (themeCss.includes("institutional-grid") || /#0c213b/i.test(themeCss)) {
        failures.push(
            "styles/theme.css must not reintroduce legacy .institutional-grid decorative patterns or dark #0c213b navigation chrome.",
        );
    }

    if (uiHardcodedColorClasses > 0) {
        failures.push(`src/components/ui/** contains ${uiHardcodedColorClasses} hardcoded palette color classes.`);
    }
    if (hardcodedColorClasses > MAX_HARDCODED_COLOR_CLASSES) {
        failures.push(
            `Hardcoded palette classes increased to ${hardcodedColorClasses}; ratchet maximum is ${MAX_HARDCODED_COLOR_CLASSES}.`,
        );
    }
    if (darkClasses > MAX_DARK_CLASSES) {
        failures.push(
            `dark: variant classes increased to ${darkClasses}; maximum is ${MAX_DARK_CLASSES}. The project is light-only.`,
        );
    }
    if (sameIntentFilledClasses > MAX_SAME_INTENT_FILLED_CLASSES) {
        failures.push(
            `Filled semantic backgrounds with same-color text increased to ${sameIntentFilledClasses}; maximum is ${MAX_SAME_INTENT_FILLED_CLASSES}. Use *-foreground text or a /10 background tint.`,
        );
    }
    if (sameIntentSolidHoverClasses > MAX_SAME_INTENT_SOLID_HOVER_CLASSES) {
        failures.push(
            `Solid semantic hover backgrounds increased to ${sameIntentSolidHoverClasses}; maximum is ${MAX_SAME_INTENT_SOLID_HOVER_CLASSES}. Use hover:bg-*/90 (or another visible state) instead of hover:bg-* matching the base filled background.`,
        );
    }
    if (semanticAlphaTextClasses > MAX_SEMANTIC_ALPHA_TEXT_CLASSES) {
        failures.push(
            `Alpha semantic text classes increased to ${semanticAlphaTextClasses}; maximum is ${MAX_SEMANTIC_ALPHA_TEXT_CLASSES}. Use the full semantic text token, or move opacity to a safe background/border.`,
        );
    }
    if (semanticAlphaClasses > MAX_SEMANTIC_ALPHA_CLASSES) {
        failures.push(
            `Alpha-modified semantic color classes increased to ${semanticAlphaClasses}; maximum is ${MAX_SEMANTIC_ALPHA_CLASSES}. Use an explicit *-muted, *-border, or hover token.`,
        );
    }
    if (responsiveViewportClasses > MAX_RESPONSIVE_VIEWPORT_CLASSES) {
        failures.push(
            `Viewport-responsive classes increased to ${responsiveViewportClasses}; maximum is ${MAX_RESPONSIVE_VIEWPORT_CLASSES}. The frontend is desktop-only.`,
        );
    }
    if (decorativeEffectClasses > MAX_DECORATIVE_EFFECT_CLASSES) {
        failures.push(
            `Decorative gradients, blur, scale/translate hover, whole-control disabled opacity, or transition-all classes increased to ${decorativeEffectClasses}; maximum is ${MAX_DECORATIVE_EFFECT_CLASSES}.`,
        );
    }
    if (nonSemanticRadiusClasses > 0) {
        failures.push(`Maintained design-system files contain ${nonSemanticRadiusClasses} non-semantic radius classes.`);
    }
    if (nonSemanticShadowClasses > 0) {
        failures.push(`Maintained design-system files contain ${nonSemanticShadowClasses} non-semantic shadow classes.`);
    }
    if (legacyRadiusClasses > MAX_LEGACY_RADIUS_CLASSES) {
        failures.push(`Legacy radius classes increased to ${legacyRadiusClasses}; ratchet maximum is ${MAX_LEGACY_RADIUS_CLASSES}.`);
    }
    if (legacyShadowClasses > MAX_LEGACY_SHADOW_CLASSES) {
        failures.push(`Legacy shadow classes increased to ${legacyShadowClasses}; ratchet maximum is ${MAX_LEGACY_SHADOW_CLASSES}.`);
    }
    if (legacyColoredShadowClasses > MAX_LEGACY_COLORED_SHADOW_CLASSES) {
        failures.push(`Legacy colored shadows increased to ${legacyColoredShadowClasses}; ratchet maximum is ${MAX_LEGACY_COLORED_SHADOW_CLASSES}.`);
    }
    if (legacyTypographyClasses > MAX_LEGACY_TYPOGRAPHY_CLASSES) {
        failures.push(`Raw or undersized typography classes increased to ${legacyTypographyClasses}; maximum is ${MAX_LEGACY_TYPOGRAPHY_CLASSES}. Use semantic type roles.`);
    }

    const appHtmlFiles: ReadonlyArray<readonly [string, PortalScope]> = [
        ["src/admin/admin.html", "admin"],
        ["src/teacher/teacher.html", "teacher"],
        ["src/student/student.html", "student"],
    ];
    for (const [path, portal] of appHtmlFiles) {
        const html = await Bun.file(path).text();
        if (/<meta\s+name=["']viewport["']/i.test(html)) {
            failures.push(`${path} must not declare a mobile viewport; the frontend is desktop-only.`);
        }
        if (!new RegExp(`<html\\b[^>]*\\bdata-portal=["']${portal}["']`, "i").test(html)) {
            failures.push(`${path} must declare data-portal="${portal}" on <html> for zero-FOUC Option B portal identity.`);
        }
    }
    if (!themeCss.includes("--breakpoint-*: initial;")) {
        failures.push("styles/theme.css must disable Tailwind's viewport breakpoints.");
    }
    if (!/html,\s*\n\s*body,\s*\n\s*#root\s*\{\s*\n\s*min-width:\s*64rem;/m.test(themeCss)) {
        failures.push("styles/theme.css must enforce the 64rem (1024px) desktop minimum width on html, body, and #root.");
    }
    if (/@media\s*[^\{]*(?:(?:min|max)-width|orientation|(?:any-)?pointer|hover)|@container\b/i.test(themeCss)) {
        failures.push("styles/theme.css must not contain device-responsive media or container queries; the frontend is desktop-only.");
    }

    console.log("Style usage:");
    console.log(`  hardcoded palette classes: ${hardcodedColorClasses}/${MAX_HARDCODED_COLOR_CLASSES}`);
    console.log(`  dark: variant classes:     ${darkClasses}/${MAX_DARK_CLASSES}`);
    console.log(`  same-intent filled pairs:  ${sameIntentFilledClasses}/${MAX_SAME_INTENT_FILLED_CLASSES}`);
    console.log(`  solid same-intent hovers:  ${sameIntentSolidHoverClasses}/${MAX_SAME_INTENT_SOLID_HOVER_CLASSES}`);
    console.log(`  semantic alpha text:       ${semanticAlphaTextClasses}/${MAX_SEMANTIC_ALPHA_TEXT_CLASSES}`);
    console.log(`  semantic alpha colors:     ${semanticAlphaClasses}/${MAX_SEMANTIC_ALPHA_CLASSES}`);
    console.log(`  responsive viewport:       ${responsiveViewportClasses}/${MAX_RESPONSIVE_VIEWPORT_CLASSES}`);
    console.log(`  decorative effects:        ${decorativeEffectClasses}/${MAX_DECORATIVE_EFFECT_CLASSES}`);
    console.log(`  ui palette classes:        ${uiHardcodedColorClasses}`);
    console.log(`  design-system raw radius:  ${nonSemanticRadiusClasses}/0`);
    console.log(`  design-system raw shadow:  ${nonSemanticShadowClasses}/0`);
    console.log(`  legacy radius classes:     ${legacyRadiusClasses}/${MAX_LEGACY_RADIUS_CLASSES}`);
    console.log(`  legacy shadow classes:     ${legacyShadowClasses}/${MAX_LEGACY_SHADOW_CLASSES}`);
    console.log(`  legacy colored shadows:    ${legacyColoredShadowClasses}/${MAX_LEGACY_COLORED_SHADOW_CLASSES}`);
    console.log(`  raw typography classes:    ${legacyTypographyClasses}/${MAX_LEGACY_TYPOGRAPHY_CLASSES}`);
    console.log(`  WCAG portal contracts:     ${passedContrastContracts}/${totalContrastContracts} (${PORTAL_SCOPES.length} portals x ${THEME_CONTRAST_CONTRACTS.length})`);

    if (failures.length === 0) return;

    console.error("\nStyle check failed:");
    for (const failure of failures) console.error(`- ${failure}`);

    const reports: Array<[string, string]> = [
        [
            "Top src/components/ui offenders:",
            topFiles(
                stats.filter((item) => item.path.startsWith("src/components/ui/")),
                "hardcodedColorClasses",
            ),
        ],
        ["Top hardcoded color files:", topFiles(stats, "hardcodedColorClasses")],
        ["Top same-intent filled semantic color files:", topFiles(stats, "sameIntentFilledClasses")],
        ["Top solid same-intent hover files:", topFiles(stats, "sameIntentSolidHoverClasses")],
        ["Top alpha semantic text files:", topFiles(stats, "semanticAlphaTextClasses")],
        ["Top alpha semantic color files:", topFiles(stats, "semanticAlphaClasses")],
        ["Top dark: variant files:", topFiles(stats, "darkClasses")],
        ["Top responsive viewport files:", topFiles(stats, "responsiveViewportClasses")],
        ["Top decorative effect files:", topFiles(stats, "decorativeEffectClasses")],
        ["Design-system raw radius files:", topFiles(stats, "nonSemanticRadiusClasses")],
        ["Design-system raw shadow files:", topFiles(stats, "nonSemanticShadowClasses")],
        ["Legacy radius files:", topFiles(stats, "legacyRadiusClasses")],
        ["Legacy shadow files:", topFiles(stats, "legacyShadowClasses")],
        ["Legacy colored-shadow files:", topFiles(stats, "legacyColoredShadowClasses")],
        ["Raw typography files:", topFiles(stats, "legacyTypographyClasses")],
    ];

    for (const [heading, report] of reports) {
        if (!report) continue;
        console.error(`\n${heading}`);
        console.error(report);
    }

    process.exit(1);
}

if (import.meta.main) await main();
