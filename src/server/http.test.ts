import { expect, test } from "bun:test";
import {
    handleServerError,
    InvalidJsonError,
    json,
    MAX_JSON_BODY_BYTES,
    parseBody,
    parseFormData,
    InvalidFormDataError,
    parsePositiveInteger,
    parsePagination,
    RequestBodyTooLargeError,
    stringValue,
    validateApiRequest,
    withPrivateApiHeaders,
    getEffectiveRequestOrigin,
} from "./http";

test("malformed multipart uploads become a client error rather than a server error", async () => {
    for (const contentType of ["multipart/form-data", "multipart/form-data; boundary=missing"]) {
        const request = new Request("https://example.com/upload", {
            method: "POST", headers: { "Content-Type": contentType }, body: "--broken",
        });
        let failure: unknown;
        try { await parseFormData(request); } catch (cause) { failure = cause; }
        expect(failure).toBeInstanceOf(InvalidFormDataError);
        const response = handleServerError(failure);
        expect(response.status).toBe(400);
        expect(await response.json()).toMatchObject({ error: { code: "INVALID_FORM_DATA" } });
    }
    const form = new FormData();
    form.append("file", new File(["id,value\n1,2"], "population.csv"));
    const parsed = await parseFormData(new Request("https://example.com/upload", { method: "POST", body: form }));
    expect(await (parsed.get("file") as File).text()).toBe("id,value\n1,2");
});

test("pagination rejects malformed and overflowing values before querying PostgreSQL", () => {
    expect(parsePagination(new URLSearchParams())).toEqual({ page: 1, pageSize: 20, offset: 0 });
    expect(parsePagination(new URLSearchParams("page=2&pageSize=200"))).toEqual({ page: 2, pageSize: 100, offset: 100 });
    for (const value of ["", "0", "-1", "1.5", "1e5", "Infinity", "NaN", "1abc", "99999999999999999999999"]) {
        for (const key of ["page", "pageSize"]) {
            expect(parsePagination(new URLSearchParams({ [key]: value }))).toBeNull();
        }
    }
    expect(parsePagination(new URLSearchParams(`page=${Number.MAX_SAFE_INTEGER}&pageSize=100`))).toBeNull();
    expect(parsePagination(new URLSearchParams("page=999999&pageSize=100"))).toEqual({ page: 999999, pageSize: 100, offset: 99999800 });
});

test("concurrent unique and foreign-key constraint failures return a conflict without database details", async () => {
    for (const property of ["errno", "code"]) {
        const uniqueErr = Object.assign(new Error("private SQL and values"), { [property]: "23505" });
        for (const cause of [uniqueErr, new Error("Failed query", { cause: uniqueErr })]) {
            const response = handleServerError(cause);
            expect(response.status).toBe(409);
            expect(await response.json()).toEqual({ success: false, error: {
                code: "CONFLICT", message: "数据已存在或已被其他操作更新，请刷新后重试",
            } });
        }

        const fkErr = Object.assign(new Error("insert or update on table \"class\" violates foreign key constraint"), { [property]: "23503" });
        for (const cause of [fkErr, new Error("Failed query", { cause: fkErr })]) {
            const response = handleServerError(cause);
            expect(response.status).toBe(409);
            const payload = await response.json();
            expect(payload).toEqual({ success: false, error: {
                code: "CONFLICT", message: "关联数据已被删除或变更，请刷新后重试",
            } });
            expect(JSON.stringify(payload)).not.toContain("foreign key");
        }
    }
});

test("parseBody parses valid JSON", async () => {
    const request = new Request("http://localhost/api", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "抽样实验" }),
    });

    expect(await parseBody<{ name: string }>(request)).toEqual({ name: "抽样实验" });
});

test("parseBody classifies empty and malformed request bodies as invalid JSON", async () => {
    for (const body of ["", "{bad"]) {
        const request = new Request("http://localhost/api", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body,
        });

        let caught: unknown;
        try {
            await parseBody(request);
        } catch (error) {
            caught = error;
        }
        expect(caught).toBeInstanceOf(InvalidJsonError);
    }
});

test("parseBody rejects declared and streamed JSON bodies above 256 KiB", async () => {
    const declared = new Request("http://localhost/api", {
        method: "POST",
        headers: { "content-length": String(MAX_JSON_BODY_BYTES + 1) },
        body: "{}",
    });
    await expect(parseBody(declared)).rejects.toBeInstanceOf(RequestBodyTooLargeError);

    const streamed = new Request("http://localhost/api", {
        method: "POST",
        body: JSON.stringify({ value: "x".repeat(MAX_JSON_BODY_BYTES) }),
    });
    let caught: unknown;
    try {
        await parseBody(streamed);
    } catch (error) {
        caught = error;
    }
    expect(caught).toBeInstanceOf(RequestBodyTooLargeError);
    const response = handleServerError(caught);
    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ error: { code: "PAYLOAD_TOO_LARGE" } });
});

test("parseBody rejects syntactically valid JSON that is not an object", async () => {
    for (const body of ["null", "[]", "true", "1", '"text"']) {
        const request = new Request("http://localhost/api", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body,
        });

        let caught: unknown;
        try {
            await parseBody(request);
        } catch (error) {
            caught = error;
        }
        expect(caught).toBeInstanceOf(InvalidJsonError);
        expect((caught as Error).message).toBe("请求体必须是 JSON 对象");
    }
});

test("stringValue accepts only runtime strings", () => {
    expect(stringValue(" S001 ")).toBe(" S001 ");
    for (const value of [null, undefined, 1, true, [], {}]) expect(stringValue(value)).toBe("");
});

test("positive integer parser rejects non-canonical and unsafe identifiers", () => {
    expect(parsePositiveInteger("10")).toBe(10);
    for (const value of ["10abc", "1.5", "1e2", "01", "-1", "0", "9007199254740992"]) {
        expect(parsePositiveInteger(value)).toBeNull();
    }
});

test("JSON responses include baseline browser security headers without dropping caller headers", () => {
    const response = json({ ok: true }, 200, { "Set-Cookie": "session=test; HttpOnly" });

    expect(response.headers.get("content-security-policy")).toContain("frame-ancestors 'self'");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(response.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(response.headers.get("permissions-policy")).toContain("camera=()");
    expect(response.headers.get("set-cookie")).toBe("session=test; HttpOnly");
});

test("handleServerError returns the standard 400 payload for invalid JSON", async () => {
    const response = handleServerError(new InvalidJsonError());

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
        success: false,
        error: {
            code: "INVALID_JSON",
            message: "请求体不是有效的 JSON",
        },
    });
});

test("API request guard rejects cross-site, same-site, and non-JSON mutation bodies while preserving bodyless same-origin writes", async () => {
    const crossSite = validateApiRequest(new Request("https://app.example/api/student/stage", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "https://evil.example", "Sec-Fetch-Site": "cross-site" },
        body: "{}",
    }));
    expect(crossSite?.status).toBe(403);
    expect(await crossSite?.json()).toMatchObject({ error: { code: "CROSS_SITE_REQUEST" } });

    const sameSiteSubdomain = validateApiRequest(new Request("https://app.uni.edu.cn/api/teacher/topics/1/copy", {
        method: "POST",
        headers: { "Sec-Fetch-Site": "same-site" },
    }));
    expect(sameSiteSubdomain?.status).toBe(403);
    expect(await sameSiteSubdomain?.json()).toMatchObject({ error: { code: "CROSS_SITE_REQUEST" } });

    const text = validateApiRequest(new Request("https://app.example/api/student/stage", {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: "{}",
    }));
    expect(text?.status).toBe(415);

    const badReferer = validateApiRequest(new Request("https://app.example/api/student/stage", {
        method: "DELETE",
        headers: { Referer: "https://evil.example/page" },
    }));
    expect(badReferer?.status).toBe(403);

    expect(validateApiRequest(new Request("https://app.example/api/student/stage", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "https://app.example", "Sec-Fetch-Site": "same-origin" },
        body: "{}",
    }))).toBeNull();

    expect(validateApiRequest(new Request("https://app.example/api/teacher/topics/1/copy", {
        method: "POST",
        headers: { Origin: "https://app.example", "Sec-Fetch-Site": "none" },
    }))).toBeNull();

    expect(validateApiRequest(new Request("https://app.example/api/admin/semesters/2", {
        method: "DELETE",
        headers: { Origin: "https://app.example", "Sec-Fetch-Site": "same-origin" },
    }))).toBeNull();

    // Missing all same-origin proofs (Origin, Referer, Sec-Fetch-Site: same-origin) must be rejected.
    const missingOriginProof = validateApiRequest(new Request("https://app.example/api/teacher/topics/1/copy", {
        method: "POST",
    }));
    expect(missingOriginProof?.status).toBe(403);
    expect(await missingOriginProof?.json()).toMatchObject({ error: { code: "INVALID_ORIGIN" } });

    const secFetchNoneWithoutOrigin = validateApiRequest(new Request("https://app.example/api/teacher/topics/1/copy", {
        method: "POST",
        headers: { "Sec-Fetch-Site": "none" },
    }));
    expect(secFetchNoneWithoutOrigin?.status).toBe(403);

    // Bodyless form Content-Type must still be rejected with 415.
    const emptyFormPost = validateApiRequest(new Request("https://app.example/api/teacher/topics/1/copy", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: "https://app.example" },
    }));
    expect(emptyFormPost?.status).toBe(415);

    // Multipart is rejected unless the route explicitly opts into allowMultipart.
    const multipartOnJsonRoute = validateApiRequest(new Request("https://app.example/api/teacher/topics/1/copy", {
        method: "POST",
        headers: { "Content-Type": "multipart/form-data; boundary=---x", Origin: "https://app.example" },
        body: "-----x--",
    }));
    expect(multipartOnJsonRoute?.status).toBe(415);

    expect(validateApiRequest(new Request("https://app.example/api/teacher/topics/1/excel", {
        method: "POST",
        headers: { "Content-Type": "multipart/form-data; boundary=---x", Origin: "https://app.example" },
        body: "-----x--",
    }), { allowMultipart: true })).toBeNull();
});

test("authenticated API wrapper always emits a private no-store policy", () => {
    const response = withPrivateApiHeaders(json({ studentId: "S001" }));
    expect(response.headers.get("Cache-Control")).toBe("no-store, private");
});

test("trusted proxy origin validation reconstructs the public HTTPS origin", () => {
    const previous = process.env.TRUST_PROXY;
    process.env.TRUST_PROXY = "1";
    try {
        const request = new Request("http://127.0.0.1:3000/api/student/login", {
            method: "POST",
            headers: {
                Host: "app.example.edu",
                Origin: "https://app.example.edu",
                "X-Forwarded-Proto": "https",
                "Content-Type": "application/json",
            },
            body: "{}",
        });
        expect(getEffectiveRequestOrigin(request)).toBe("https://app.example.edu");
        expect(validateApiRequest(request)).toBeNull();
    } finally {
        if (previous === undefined) delete process.env.TRUST_PROXY;
        else process.env.TRUST_PROXY = previous;
    }
});

test("parseBody rejects NUL characters before any route stores them", async () => {
    const request = new Request("https://example.com", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "NUL\u0000name" }),
    });
    const failure = await parseBody(request).catch((cause: unknown) => cause);
    expect(failure).toBeInstanceOf(InvalidJsonError);
    expect((failure as Error).message).toContain("空字符");
    const plain = new Request("https://example.com", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "正常" }),
    });
    await expect(parseBody(plain)).resolves.toEqual({ name: "正常" });
});
