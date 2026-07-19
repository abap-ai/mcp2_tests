/**
 * §4.2 coverage battery: Mcp-Param value handling, CORS/Origin, HTTP method
 * gate, cursor pagination, task TTL, and prompts/get MRTR gates — all against
 * the live ABAP system via raw HTTP.
 */
import { endpoints, getEndpointUrl } from "../config.js";
import {
    post, parseJsonRpc, rpcResult, rpcError,
    legacyRequest, modernRequest,
    modernMeta, modernMetaWithElicitation, modernMetaWithTasks,
    baseModernHeaders, baseLegacyHeaders,
} from "../helpers/rawHttp.js";

type JsonObject = Record<string, unknown>;

const fullPath = endpoints.full;
const fullUrl = getEndpointUrl(fullPath).toString();

function typedArgsBody(id: string, args: JsonObject): JsonObject {
    return modernRequest(id, "tools/call", { name: "typed_args", arguments: args });
}

const typedArgsHeaders = {
    ...baseModernHeaders,
    "Mcp-Method": "tools/call",
    "Mcp-Name": "typed_args",
} as const;

function firstText(result: JsonObject): string {
    const content = result["content"] as Array<{ text: string }>;
    return content[0].text;
}

describe("Raw HTTP — Mcp-Param value handling (typed_args)", () => {
    test("string/integer/boolean params round-trip through typed getters", async () => {
        const resp = await post(fullPath, typedArgsBody("ta1", { label: "hi", count: 42, flag: true }), {
            ...typedArgsHeaders,
            "Mcp-Param-Label": "hi",
            "Mcp-Param-Count": "42",
            "Mcp-Param-Flag": "true",
        });
        expect(resp.status).toBe(200);
        const text = firstText(rpcResult(await parseJsonRpc(resp)));
        // abap_bool renders as X; bind_arguments and the getters must agree.
        expect(text).toBe("label=hi;count=42;flag=X;getter_count=42;getter_flag=X");
    });

    test("base64 sentinel value decodes before comparison", async () => {
        const resp = await post(fullPath, typedArgsBody("ta2", { label: "hello world" }), {
            ...typedArgsHeaders,
            "Mcp-Param-Label": "=?base64?aGVsbG8gd29ybGQ=?=",
        });
        expect(resp.status).toBe(200);
        expect(firstText(rpcResult(await parseJsonRpc(resp)))).toContain("label=hello world");
    });

    test("invalid base64 inside the sentinel is a header mismatch", async () => {
        const resp = await post(fullPath, typedArgsBody("ta3", { label: "x" }), {
            ...typedArgsHeaders,
            "Mcp-Param-Label": "=?base64?!!!not-base64!!!?=",
        });
        expect(resp.status).toBe(400);
        expect(rpcError(await parseJsonRpc(resp)).code).toBe(-32020);
    });

    test("non-lowercase =?BASE64? sentinel is treated as a literal", async () => {
        // Spec-clarified 2026-06-29 (PR #2937): only lowercase =?base64? is the
        // sentinel. The uppercase form is an ordinary literal and matches itself.
        const literal = "=?BASE64?aGVsbG8=?=";
        const resp = await post(fullPath, typedArgsBody("ta4", { label: literal }), {
            ...typedArgsHeaders,
            "Mcp-Param-Label": literal,
        });
        expect(resp.status).toBe(200);
        expect(firstText(rpcResult(await parseJsonRpc(resp)))).toContain(`label=${literal}`);
    });

    test("integer headers compare numerically (042 == 42)", async () => {
        const resp = await post(fullPath, typedArgsBody("ta5", { count: 42 }), {
            ...typedArgsHeaders,
            "Mcp-Param-Count": "042",
        });
        expect(resp.status).toBe(200);
        expect(firstText(rpcResult(await parseJsonRpc(resp)))).toContain("count=42");
    });

    test("boolean headers must be lowercase true/false", async () => {
        const resp = await post(fullPath, typedArgsBody("ta6", { flag: true }), {
            ...typedArgsHeaders,
            "Mcp-Param-Flag": "True",
        });
        expect(resp.status).toBe(400);
        expect(rpcError(await parseJsonRpc(resp)).code).toBe(-32020);
    });

    test("null argument with a present header is a mismatch", async () => {
        const resp = await post(fullPath, typedArgsBody("ta7", { label: null }), {
            ...typedArgsHeaders,
            "Mcp-Param-Label": "anything",
        });
        expect(resp.status).toBe(400);
        expect(rpcError(await parseJsonRpc(resp)).code).toBe(-32020);
    });

    test("case-insensitively duplicated x-mcp-header suffixes reject the call", async () => {
        const body = modernRequest("ta8", "tools/call", { name: "dup_hdr", arguments: {} });
        const resp = await post(fullPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/call",
            "Mcp-Name": "dup_hdr",
        });
        expect(resp.status).toBe(200);
        expect(rpcError(await parseJsonRpc(resp)).code).toBe(-32602);
    });
});

describe("Raw HTTP — CORS / Origin policy", () => {
    const listBody = () => modernRequest("cors1", "tools/list", {});
    const listHeaders = { ...baseModernHeaders, "Mcp-Method": "tools/list" } as const;

    test("allowed Origin is echoed with Vary: Origin", async () => {
        const resp = await post(fullPath, listBody(), {
            ...listHeaders,
            "Origin": "https://allowed.example",
        });
        expect(resp.status).toBe(200);
        expect(resp.headers.get("access-control-allow-origin")).toBe("https://allowed.example");
        expect(resp.headers.get("vary")).toContain("Origin");
    });

    test("Origin comparison is case-insensitive", async () => {
        const resp = await post(fullPath, listBody(), {
            ...listHeaders,
            "Origin": "HTTPS://ALLOWED.EXAMPLE",
        });
        expect(resp.status).toBe(200);
        expect(resp.headers.get("access-control-allow-origin")).toBe("HTTPS://ALLOWED.EXAMPLE");
        expect(resp.headers.get("vary")).toContain("Origin");
    });

    test("request without Origin is accepted without CORS response headers", async () => {
        const resp = await post(fullPath, listBody(), listHeaders);
        expect(resp.status).toBe(200);
        expect(resp.headers.get("access-control-allow-origin")).toBeNull();
    });

    test("disallowed Origin gets 403 on POST", async () => {
        const resp = await post(fullPath, listBody(), {
            ...listHeaders,
            "Origin": "https://evil.example",
        });
        expect(resp.status).toBe(403);
        const err = rpcError(await parseJsonRpc(resp));
        expect(err.code).toBe(-32600);
        expect(err.message).toContain("Origin");
    });

    test("preflight from an allowed Origin allows requested Mcp-Param-* headers only", async () => {
        const resp = await fetch(fullUrl, {
            method: "OPTIONS",
            headers: {
                "Origin": "https://allowed.example",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "Mcp-Param-Count, X-Custom-Header",
            },
        });
        expect(resp.status).toBe(204);
        expect(resp.headers.get("access-control-allow-methods")).toBe("POST, OPTIONS");
        const allowHeaders = resp.headers.get("access-control-allow-headers") ?? "";
        expect(allowHeaders).toContain("Mcp-Param-Count");
        expect(allowHeaders).not.toContain("X-Custom-Header");
        expect(resp.headers.get("access-control-allow-origin")).toBe("https://allowed.example");
    });

    test("preflight from a disallowed Origin gets 403", async () => {
        const resp = await fetch(fullUrl, {
            method: "OPTIONS",
            headers: {
                "Origin": "https://evil.example",
                "Access-Control-Request-Method": "POST",
            },
        });
        expect(resp.status).toBe(403);
    });
});

describe("Raw HTTP — method gate", () => {
    test("DELETE gets 405 with Allow: POST, OPTIONS", async () => {
        const resp = await fetch(fullUrl, { method: "DELETE" });
        expect(resp.status).toBe(405);
        expect(resp.headers.get("allow")).toBe("POST, OPTIONS");
    });
});

describe("Raw HTTP — cursor pagination", () => {
    test("tools/list first page carries nextCursor", async () => {
        const resp = await post(fullPath, modernRequest("pg1", "tools/list", {}), {
            ...baseModernHeaders,
            "Mcp-Method": "tools/list",
        });
        const result = rpcResult(await parseJsonRpc(resp));
        expect(result["nextCursor"]).toBe("page2");
        const names = (result["tools"] as Array<{ name: string }>).map(t => t.name);
        expect(names).toContain("echo");
        expect(names).not.toContain("page2_marker");
    });

    test("tools/list second page is reachable via the cursor", async () => {
        const resp = await post(fullPath, modernRequest("pg2", "tools/list", { cursor: "page2" }), {
            ...baseModernHeaders,
            "Mcp-Method": "tools/list",
        });
        const result = rpcResult(await parseJsonRpc(resp));
        const names = (result["tools"] as Array<{ name: string }>).map(t => t.name);
        expect(names).toEqual(["page2_marker"]);
        expect(result["nextCursor"]).toBeUndefined();
    });

    test("tools/list with an unknown cursor is rejected", async () => {
        const resp = await post(fullPath, modernRequest("pg3", "tools/list", { cursor: "bogus" }), {
            ...baseModernHeaders,
            "Mcp-Method": "tools/list",
        });
        expect(rpcError(await parseJsonRpc(resp)).code).toBe(-32602);
    });

    test("legacy tasks/list with a malformed cursor is rejected", async () => {
        const resp = await post(fullPath, legacyRequest("pg4", "tasks/list", { cursor: "garbage" }), baseLegacyHeaders);
        expect(rpcError(await parseJsonRpc(resp)).code).toBe(-32602);
    });

    test.each([
        ["resources/list", "resources", "resources-page2", "uri", "mcp2://test/page2"],
        ["resources/templates/list", "resourceTemplates", "templates-page2", "name", "page2-template"],
        ["prompts/list", "prompts", "prompts-page2", "name", "page2-prompt"],
    ] as const)("%s exposes a reachable second page", async (method, resultKey, cursor, field, expected) => {
        const first = await post(fullPath, modernRequest(`page-${method}-1`, method), {
            ...baseModernHeaders,
            "Mcp-Method": method,
        });
        const firstResult = rpcResult(await parseJsonRpc(first));
        expect(firstResult["nextCursor"]).toBe(cursor);

        const second = await post(fullPath, modernRequest(`page-${method}-2`, method, { cursor }), {
            ...baseModernHeaders,
            "Mcp-Method": method,
        });
        const entries = rpcResult(await parseJsonRpc(second))[resultKey] as JsonObject[];
        expect(entries.some(entry => entry[field] === expected)).toBe(true);
    });

    test.each(["resources/list", "resources/templates/list", "prompts/list"])(
        "%s rejects an unknown cursor",
        async method => {
            const resp = await post(fullPath, modernRequest(`bad-page-${method}`, method, { cursor: "unknown" }), {
                ...baseModernHeaders,
                "Mcp-Method": method,
            });
            expect(rpcError(await parseJsonRpc(resp)).code).toBe(-32602);
        },
    );
});

describe("Raw HTTP — task TTL and negatives", () => {
    test("task_with_ttl surfaces ttlMs and pollIntervalMs through create and tasks/get", async () => {
        const callBody = modernRequest("ttl1", "tools/call", { name: "task_with_ttl" }, modernMetaWithTasks());
        const callResp = await post(fullPath, callBody, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/call",
            "Mcp-Name": "task_with_ttl",
        });
        // Modern task shapes are flat: fields live at the result root, and
        // createdAt / lastUpdatedAt are always present.
        const created = rpcResult(await parseJsonRpc(callResp)) as JsonObject;
        expect(created["ttlMs"]).toBe(120000);
        expect(created["pollIntervalMs"]).toBe(750);
        expect(typeof created["createdAt"]).toBe("string");
        expect(typeof created["lastUpdatedAt"]).toBe("string");

        const taskId = created["taskId"] as string;
        const getBody = modernRequest("ttl2", "tasks/get", { taskId }, modernMetaWithTasks());
        const getResp = await post(fullPath, getBody, {
            ...baseModernHeaders, "Mcp-Method": "tasks/get", "Mcp-Name": taskId,
        });
        const fetched = rpcResult(await parseJsonRpc(getResp)) as JsonObject;
        expect(fetched["ttlMs"]).toBe(120000);
        expect(fetched["pollIntervalMs"]).toBe(750);
    });

    test("tasks/get for an unknown task id is rejected", async () => {
        const taskId = "00000000000000000000000000000000";
        const getBody = modernRequest("ttl3", "tasks/get", { taskId }, modernMetaWithTasks());
        const resp = await post(fullPath, getBody, {
            ...baseModernHeaders, "Mcp-Method": "tasks/get", "Mcp-Name": taskId,
        });
        expect(rpcError(await parseJsonRpc(resp)).code).toBe(-32602);
    });
});

describe("Raw HTTP — prompts/get MRTR gates", () => {
    const promptHeaders = {
        ...baseModernHeaders,
        "Mcp-Method": "prompts/get",
        "Mcp-Name": "elicit_prompt",
    } as const;

    test("modern client with elicitation gets inputRequired from prompts/get", async () => {
        const body = modernRequest("pm1", "prompts/get", { name: "elicit_prompt" }, modernMetaWithElicitation());
        const resp = await post(fullPath, body, promptHeaders);
        expect(resp.status).toBe(200);
        const result = rpcResult(await parseJsonRpc(resp));
        expect(result["resultType"]).toBe("input_required");
        expect(result["requestState"]).toBe("prompt-state-1");
        const requests = result["inputRequests"] as Record<string, JsonObject>;
        expect(requests["topic"]["method"]).toBe("elicitation/create");
        const params = requests["topic"]["params"] as JsonObject;
        const schema = params["requestedSchema"] as JsonObject;
        expect((schema["properties"] as JsonObject)["topic"]).toBeDefined();
        expect(schema["required"]).toEqual(["topic"]);
    });

    test("retry with inputResponses completes the prompt", async () => {
        const body = modernRequest("pm2", "prompts/get", {
            name: "elicit_prompt",
            requestState: "prompt-state-1",
            inputResponses: { topic: { action: "accept", content: { topic: "abap" } } },
        }, modernMetaWithElicitation());
        const resp = await post(fullPath, body, promptHeaders);
        expect(resp.status).toBe(200);
        const result = rpcResult(await parseJsonRpc(resp));
        expect(result["resultType"]).toBe("complete");
        const messages = result["messages"] as Array<{ content: { text: string } }>;
        expect(messages[0].content.text).toContain("prompt-state-1");
        expect(messages[0].content.text).toContain("abap");
    });

    test("retry with another input key is rejected", async () => {
        const body = modernRequest("pm2b", "prompts/get", {
            name: "elicit_prompt",
            requestState: "prompt-state-1",
            inputResponses: { other: { action: "accept" } },
        }, modernMetaWithElicitation());
        const resp = await post(fullPath, body, promptHeaders);
        expect(resp.status).toBe(200);
        const err = rpcError(await parseJsonRpc(resp));
        expect(err.code).toBe(-32602);
        expect(err.message).toContain("topic");
    });

    test("modern client without elicitation capability is rejected with -32021", async () => {
        const body = modernRequest("pm3", "prompts/get", { name: "elicit_prompt" }, modernMeta());
        const resp = await post(fullPath, body, promptHeaders);
        expect(resp.status).toBe(400);
        expect(rpcError(await parseJsonRpc(resp)).code).toBe(-32021);
    });

    test("legacy client is rejected with -32600 by the framework gate", async () => {
        const body = legacyRequest("pm4", "prompts/get", { name: "elicit_prompt" });
        const resp = await post(fullPath, body, baseLegacyHeaders);
        expect(resp.status).toBe(200);
        const err = rpcError(await parseJsonRpc(resp));
        expect(err.code).toBe(-32600);
        expect(err.message).toContain("inputRequired");
    });
});

describe("Raw HTTP — legacy version negotiation", () => {
    test("unsupported protocolVersion in initialize gets a counter-offer of 2025-11-25", async () => {
        // Per the 2025 spec revisions the server MUST respond with a version
        // it supports (preferably the latest) instead of erroring — real
        // clients request old defaults like 2024-11-05 and then accept the
        // counter-offer or disconnect.
        for (const requested of ["2024-11-05", "2026-07-28"]) {
            const body = legacyRequest("lv1", "initialize", {
                protocolVersion: requested,
                capabilities: {},
                clientInfo: { name: "raw-mcp2-test", version: "1.0.0" },
            });
            const resp = await post(fullPath, body, { "Content-Type": "application/json" });
            expect(resp.status).toBe(200);
            const result = rpcResult(await parseJsonRpc(resp));
            expect(result["protocolVersion"]).toBe("2025-11-25");
            expect(result["serverInfo"]).toBeDefined();
        }
    });

    test("initialize without protocolVersion is invalid params", async () => {
        const body = legacyRequest("lv3", "initialize", {
            capabilities: {},
            clientInfo: { name: "raw-mcp2-test", version: "1.0.0" },
        });
        const resp = await post(fullPath, body, { "Content-Type": "application/json" });
        expect(rpcError(await parseJsonRpc(resp)).code).toBe(-32602);
    });

    test("legacy initialize surfaces serverInfo.icons", async () => {
        const body = legacyRequest("lv2", "initialize", {
            protocolVersion: "2025-11-25",
            capabilities: {},
            clientInfo: { name: "raw-mcp2-test", version: "1.0.0" },
        });
        const resp = await post(fullPath, body, { "Content-Type": "application/json" });
        expect(resp.status).toBe(200);
        const result = rpcResult(await parseJsonRpc(resp));
        const serverInfo = result["serverInfo"] as { icons?: { src: string; theme?: string }[] };
        expect(serverInfo.icons).toHaveLength(2);
        expect(serverInfo.icons?.[0].src).toBe("https://example.com/mcp2/icon.png");
        expect(serverInfo.icons?.[1].theme).toBe("dark");
    });
});
