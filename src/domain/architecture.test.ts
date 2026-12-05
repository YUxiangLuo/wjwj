import { expect, test } from "bun:test";
import { dirname, relative, resolve } from "node:path";

const root = resolve(import.meta.dir, "../..");

test("domain calculations and contracts do not depend on applications or host services", async () => {
    const visited = new Set<string>();
    async function inspect(path: string) {
        if (visited.has(path)) return;
        visited.add(path);
        const relativePath = relative(root, path);
        expect(relativePath).not.toMatch(/^src\/(?:student|teacher|admin|db|server|components|hooks)\//);
        const source = (await Bun.file(path).text()).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
        expect(source).not.toMatch(/\b(?:process|Bun|window|document|localStorage)\s*\./);
        expect(source).not.toMatch(/\bfetch\s*\(/);
        for (const match of source.matchAll(/(?:from\s*|import\s*\()\s*["']([^"']+)["']/g)) {
            const specifier = match[1]!;
            expect(specifier).not.toMatch(/^(?:node:|bun$|react(?:$|\/)|drizzle-orm)/);
            if (!specifier.startsWith(".") && !specifier.startsWith("@/")) continue;
            const base = specifier.startsWith("@/") ? resolve(root, "src", specifier.slice(2)) : resolve(dirname(path), specifier);
            const target = /\.tsx?$/.test(base) ? base : `${base}.ts`;
            await inspect(target);
        }
    }
    for await (const path of new Bun.Glob("src/domain/**/*.ts").scan({ cwd: root })) {
        if (!path.endsWith(".test.ts")) await inspect(resolve(root, path));
    }
    expect(visited.size).toBeGreaterThan(0);
});

test("all non-test source and script modules are reachable from active entrypoints", async () => {
    const allFiles = new Set<string>();
    for (const pattern of ["src/**/*.{ts,tsx}", "scripts/**/*.{ts,tsx}"]) {
        for await (const f of new Bun.Glob(pattern).scan({ cwd: root })) {
            if (f.endsWith(".test.ts") || f.endsWith(".test.tsx") || f.endsWith(".d.ts")) continue;
            if (f.startsWith("src/test-utils/")) continue;
            allFiles.add(resolve(root, f));
        }
    }

    const entryGlobs = [
        "src/index.ts",
        "src/student/student.tsx",
        "src/teacher/teacher.tsx",
        "src/admin/admin.tsx",
        "src/student/experiment/*-worker.ts",
        "src/db/{migrate,clean,bootstrap-admin,test-database-guard}.ts",
        "src/db/seeds/*.ts",
        "scripts/*.ts",
    ];
    const roots: string[] = [];
    for (const pattern of entryGlobs) {
        for await (const f of new Bun.Glob(pattern).scan({ cwd: root })) {
            if (!f.endsWith(".test.ts") && !f.endsWith(".test.tsx")) {
                roots.push(resolve(root, f));
            }
        }
    }

    const tryResolve = (base: string): string | null => {
        const candidates = [
            base,
            `${base}.ts`,
            `${base}.tsx`,
            resolve(base, "index.ts"),
            resolve(base, "index.tsx"),
        ];
        for (const candidate of candidates) {
            if (allFiles.has(candidate)) return candidate;
        }
        return null;
    };

    const visited = new Set<string>();
    const queue = [...roots];
    const importPattern = /(?:from\s+|import\s*\(\s*|import\s+|new\s+URL\s*\(\s*)["']([^"']+)["']/g;

    while (queue.length > 0) {
        const cur = queue.pop()!;
        if (visited.has(cur) || !allFiles.has(cur)) continue;
        visited.add(cur);
        const raw = await Bun.file(cur).text();
        const stripped = raw.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
        for (const match of stripped.matchAll(importPattern)) {
            const spec = match[1]!.split("?")[0]!;
            if (!spec.startsWith(".") && !spec.startsWith("@/")) continue;
            const base = spec.startsWith("@/")
                ? resolve(root, "src", spec.slice(2))
                : resolve(dirname(cur), spec);
            const resolved = tryResolve(base);
            if (resolved && !visited.has(resolved)) queue.push(resolved);
        }
    }

    const unreachable = [...allFiles]
        .filter((f) => !visited.has(f))
        .map((f) => relative(root, f))
        .sort();
    expect(unreachable).toEqual([]);
});

test("non-test, non-seed business source files stay within the 900-line complexity budget", async () => {
    const MAX_LINES = 900;
    const violations: string[] = [];

    for await (const file of new Bun.Glob("src/**/*.{ts,tsx}").scan({ cwd: root })) {
        if (file.endsWith(".test.ts") || file.endsWith(".test.tsx") || file.endsWith(".d.ts")) continue;
        if (file.startsWith("src/test-utils/") || file.startsWith("src/db/seeds/")) continue;
        const text = await Bun.file(resolve(root, file)).text();
        const lineCount = text.split("\n").length;
        if (lineCount > MAX_LINES) {
            violations.push(`${file} (${lineCount} lines > ${MAX_LINES})`);
        }
    }

    expect(violations).toEqual([]);
});
