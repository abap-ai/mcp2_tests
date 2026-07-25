import { endpoints, getEndpointUrl } from "../config.js";
import {
    MODERN_VERSION,
    LEGACY_VERSIONS,
    baseModernHeaders,
    baseLegacyHeaders,
    modernRequest,
    modernMetaWithTasks,
    modernMetaWithSampling,
    modernMetaWithElicitation,
    modernMetaWithElicitationUrl,
    legacyRequest,
    post,
    postModern,
    parseJsonRpc,
    rpcError,
    rpcResult,
} from "../helpers/rawHttp.js";

const demoBasicPath = endpoints.demoBasic;

describe("Raw HTTP protocol — modern era validation", () => {
    // These tests verify framework-level header validation and work against any registered server.
    // Using demoBasicPath (/DEMO/BASIC) which is always deployed.
    test("missing Mcp-Protocol-Version header returns -32020", async () => {
        const body = modernRequest("r1", "tools/list");
        const headers: Record<string, string> = {
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
            "Mcp-Method": "tools/list",
        };
        const resp = await post(demoBasicPath, body, headers);
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32020);
    });

    test("missing Mcp-Method header returns -32020", async () => {
        const body = modernRequest("r2", "tools/list");
        const headers: Record<string, string> = {
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
            "Mcp-Protocol-Version": MODERN_VERSION,
        };
        const resp = await post(demoBasicPath, body, headers);
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32020);
    });

    test("Mcp-Method mismatch from JSON method returns -32020", async () => {
        const body = modernRequest("r3", "tools/list");
        const resp = await post(demoBasicPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "prompts/list",
        });
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32020);
    });

    test("missing _meta on non-discover method returns -32602", async () => {
        const body = {
            jsonrpc: "2.0",
            id: "r4",
            method: "tools/list",
            params: {},
        };
        const resp = await post(demoBasicPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/list",
        });
        expect(resp.status).toBe(400);
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32602);
    });

    test("matching unsupported header and _meta version returns -32022", async () => {
        const body = modernRequest("r5", "tools/list", {}, {
            "io.modelcontextprotocol/protocolVersion": "2099-01-01",
            "io.modelcontextprotocol/clientInfo": { name: "x", version: "1" },
            "io.modelcontextprotocol/clientCapabilities": {},
        });
        const resp = await postModern(demoBasicPath, body, {
            "Mcp-Protocol-Version": "2099-01-01",
        });
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32022);
    });

    test("header/body version mismatch is symmetric", async () => {
        const body = modernRequest("r5b", "tools/list", {}, {
            "io.modelcontextprotocol/protocolVersion": LEGACY_VERSIONS[0],
            "io.modelcontextprotocol/clientInfo": { name: "x", version: "1" },
            "io.modelcontextprotocol/clientCapabilities": {},
        });
        const resp = await post(demoBasicPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/list",
        });
        expect(rpcError(await parseJsonRpc(resp)).code).toBe(-32020);
    });

    test("tools/call without Mcp-Name returns -32020", async () => {
        const body = modernRequest("r6", "tools/call", { name: "echo", arguments: { message: "x" } });
        const resp = await post(demoBasicPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/call",
        });
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32020);
    });

    test("tools/call with Mcp-Name mismatch returns -32020", async () => {
        const body = modernRequest("r7", "tools/call", { name: "echo", arguments: { message: "x" } });
        const resp = await post(demoBasicPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/call",
            "Mcp-Name": "other_tool",
        });
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32020);
    });

    test("resources/read requires Mcp-Name = URI value", async () => {
        const body = modernRequest("r8", "resources/read", { uri: "mcp2://test/text" });
        const resp = await post(demoBasicPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "resources/read",
            "Mcp-Name": "wrong-name",
        });
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32020);
    });

    test("prompts/get without Mcp-Name returns -32020", async () => {
        const body = modernRequest("r9", "prompts/get", { name: "simple" });
        const resp = await post(demoBasicPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "prompts/get",
        });
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32020);
    });

    test.each([
        ["_meta is not an object", []],
        ["clientInfo is not an object", {
            "io.modelcontextprotocol/protocolVersion": MODERN_VERSION,
            "io.modelcontextprotocol/clientInfo": "client",
            "io.modelcontextprotocol/clientCapabilities": {},
        }],
        ["clientInfo name is empty", {
            "io.modelcontextprotocol/protocolVersion": MODERN_VERSION,
            "io.modelcontextprotocol/clientInfo": { name: "", version: "1" },
            "io.modelcontextprotocol/clientCapabilities": {},
        }],
        ["clientInfo version is missing", {
            "io.modelcontextprotocol/protocolVersion": MODERN_VERSION,
            "io.modelcontextprotocol/clientInfo": { name: "client" },
            "io.modelcontextprotocol/clientCapabilities": {},
        }],
        ["clientCapabilities is missing", {
            "io.modelcontextprotocol/protocolVersion": MODERN_VERSION,
            "io.modelcontextprotocol/clientInfo": { name: "client", version: "1" },
        }],
        ["clientCapabilities is not an object", {
            "io.modelcontextprotocol/protocolVersion": MODERN_VERSION,
            "io.modelcontextprotocol/clientInfo": { name: "client", version: "1" },
            "io.modelcontextprotocol/clientCapabilities": [],
        }],
        ["extensions is not an object", {
            "io.modelcontextprotocol/protocolVersion": MODERN_VERSION,
            "io.modelcontextprotocol/clientInfo": { name: "client", version: "1" },
            "io.modelcontextprotocol/clientCapabilities": { extensions: [] },
        }],
    ] as const)("malformed modern metadata: %s", async (_label, meta) => {
        const body = {
            jsonrpc: "2.0",
            id: "bad-meta",
            method: "tools/list",
            params: { _meta: meta },
        };
        const resp = await post(demoBasicPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/list",
        });
        expect(resp.status).toBe(400);
        expect(rpcError(await parseJsonRpc(resp)).code).toBe(-32602);
    });

    // io.modelcontextprotocol/clientInfo became optional in the 2026-07-28 draft
    // on 2026-07-16 (clients SHOULD include it, but omitting it entirely is
    // conformant) - this used to be part of the malformed-metadata table above.
    test("modern request with no clientInfo in _meta succeeds", async () => {
        const body = {
            jsonrpc: "2.0",
            id: "no-client-info",
            method: "tools/list",
            params: {
                _meta: {
                    "io.modelcontextprotocol/protocolVersion": MODERN_VERSION,
                    "io.modelcontextprotocol/clientCapabilities": {},
                },
            },
        };
        const resp = await post(demoBasicPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/list",
        });
        expect(resp.status).toBe(200);
        const result = rpcResult(await parseJsonRpc(resp));
        expect(result["resultType"]).toBe("complete");
    });

    test("unknown per-request logLevel is invalid params", async () => {
        const body = modernRequest("bad-log-level", "tools/list", {}, {
            "io.modelcontextprotocol/protocolVersion": MODERN_VERSION,
            "io.modelcontextprotocol/clientInfo": { name: "client", version: "1" },
            "io.modelcontextprotocol/clientCapabilities": {},
            "io.modelcontextprotocol/logLevel": "verbose",
        });
        const resp = await postModern(demoBasicPath, body);
        expect(resp.status).toBe(400);
        expect(rpcError(await parseJsonRpc(resp)).code).toBe(-32602);
    });

    test("modern responses never issue a session and ignore the removed session header", async () => {
        const body = modernRequest("modern-session", "tools/list");
        const resp = await postModern(demoBasicPath, body, { "Mcp-Session-Id": "obsolete" });
        expect(resp.status).toBe(200);
        expect(resp.headers.get("mcp-session-id")).toBeNull();
    });
});

describe("Raw HTTP protocol — server/discover", () => {
    // server/discover requires valid _meta like all other modern methods (Fix 2).
    test("server/discover with _meta returns supportedVersions and resultType=complete", async () => {
        const body = modernRequest("d1", "server/discover");
        const resp = await post(demoBasicPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "server/discover",
        });
        expect(resp.status).toBe(200);
        const parsed = await parseJsonRpc(resp);
        const result = rpcResult(parsed);
        expect(result["supportedVersions"]).toContain(MODERN_VERSION);
        expect(result["resultType"]).toBe("complete");
    });

    test("a server that overrides nothing gets the conservative cache default", async () => {
        // TEST/MINIMAL overrides none of the identity or cache getters, so it
        // is the honest place to pin the SDK defaults (ttlMs 0 / private).
        // DEMO/BASIC deliberately overrides get_discover_cache — see below.
        const body = modernRequest("d2", "server/discover");
        const resp = await post(endpoints.minimal, body, {
            ...baseModernHeaders,
            "Mcp-Method": "server/discover",
        });
        const parsed = await parseJsonRpc(resp);
        const result = rpcResult(parsed);
        expect(result["cacheScope"]).toBe("private");
        expect(result["ttlMs"]).toBe(0);
    });

    test("demo basic advertises its explicit discover cache policy", async () => {
        const body = modernRequest("d2b", "server/discover");
        const resp = await post(demoBasicPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "server/discover",
        });
        const result = rpcResult(await parseJsonRpc(resp));
        // Discovery describes the server's shape, not user data: long TTL,
        // shareable across authorization contexts.
        expect(result["cacheScope"]).toBe("public");
        expect(result["ttlMs"]).toBe(3600000);
    });

    test("full server discover carries identity fields and custom cache hints", async () => {
        const body = modernRequest("d4", "server/discover");
        const resp = await post(endpoints.full, body, {
            ...baseModernHeaders,
            "Mcp-Method": "server/discover",
        });
        expect(resp.status).toBe(200);
        const result = rpcResult(await parseJsonRpc(resp));
        // Identity lives in _meta only (see the "... (via _meta)" tests below);
        // the 2026-07-16 schema change removed it from the discover body.
        // Legacy initialize (below) keeps its top-level serverInfo.
        expect(result).not.toHaveProperty("serverInfo");
        const meta = result["_meta"] as Record<string, unknown>;
        const serverInfo = meta["io.modelcontextprotocol/serverInfo"] as Record<string, string>;
        expect(serverInfo["title"]).toBe("MCP2 Full Test Server");
        expect(serverInfo["description"]).toBe("Exercises every SDK entry point end-to-end.");
        expect(serverInfo["websiteUrl"]).toBe("https://example.com/mcp2");
        expect(result["ttlMs"]).toBe(3600000);
        expect(result["cacheScope"]).toBe("public");
    });

    test("full server legacy initialize carries the same identity fields", async () => {
        const body = {
            jsonrpc: "2.0",
            id: "d5",
            method: "initialize",
            params: {
                protocolVersion: "2025-11-25",
                capabilities: {},
                clientInfo: { name: "raw-legacy-test", version: "1.0.0" },
            },
        };
        const resp = await post(endpoints.full, body, {
            "Content-Type": "application/json",
            "Accept": "application/json",
        });
        const result = rpcResult(await parseJsonRpc(resp));
        const serverInfo = result["serverInfo"] as Record<string, string>;
        expect(serverInfo["title"]).toBe("MCP2 Full Test Server");
        expect(serverInfo["websiteUrl"]).toBe("https://example.com/mcp2");
    });

    test("server/discover without Mcp-Method header returns -32020", async () => {
        const body = modernRequest("d3", "server/discover");
        const resp = await post(demoBasicPath, body, {
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
            "Mcp-Protocol-Version": MODERN_VERSION,
        });
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32020);
    });

    // The following three serverInfo checks read _meta directly over raw HTTP,
    // supplementing the SDK-based checks in modern/discover.test.ts (which go
    // through client.getServerVersion(); since 2.0.0-beta.5 the SDK feeds that
    // from _meta["io.modelcontextprotocol/serverInfo"] too). The modern era has
    // exactly one identity location — the discover body carries none.
    test("modern discover serverInfo has name and version (via _meta)", async () => {
        const body = modernRequest("d6", "server/discover");
        const resp = await post(demoBasicPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "server/discover",
        });
        const result = rpcResult(await parseJsonRpc(resp));
        const meta = result["_meta"] as Record<string, unknown>;
        const serverInfo = meta["io.modelcontextprotocol/serverInfo"] as { name?: string; version?: string };
        expect(serverInfo.name).toBeTruthy();
        expect(serverInfo.version).toBeTruthy();
    });

    test("minimal server discover serverInfo name is mcp2-test-minimal (via _meta)", async () => {
        const body = modernRequest("d7", "server/discover");
        const resp = await post(endpoints.minimal, body, {
            ...baseModernHeaders,
            "Mcp-Method": "server/discover",
        });
        const result = rpcResult(await parseJsonRpc(resp));
        const meta = result["_meta"] as Record<string, unknown>;
        const serverInfo = meta["io.modelcontextprotocol/serverInfo"] as { name?: string; version?: string };
        expect(serverInfo.name).toBe("mcp2-test-minimal");
        expect(serverInfo.version).toBe("1.0.0");
    });

    test("full server discover serverInfo.icons surface (via _meta)", async () => {
        const body = modernRequest("d8", "server/discover");
        const resp = await post(endpoints.full, body, {
            ...baseModernHeaders,
            "Mcp-Method": "server/discover",
        });
        const result = rpcResult(await parseJsonRpc(resp));
        const meta = result["_meta"] as Record<string, unknown>;
        const serverInfo = meta["io.modelcontextprotocol/serverInfo"] as {
            icons?: { src: string; mimeType?: string; sizes?: string[]; theme?: string }[];
        };
        expect(serverInfo.icons).toEqual([
            {
                src: "https://example.com/mcp2/icon.png",
                mimeType: "image/png",
                sizes: ["48x48", "96x96"],
                theme: "light",
            },
            {
                src: "https://example.com/mcp2/icon-dark.svg",
                theme: "dark",
            },
        ]);
    });
});

describe("Raw HTTP protocol — resultType stamping", () => {
    test("modern tools/list response has resultType=complete", async () => {
        const body = modernRequest("rt1", "tools/list");
        const resp = await postModern(demoBasicPath, body);
        const parsed = await parseJsonRpc(resp);
        expect(rpcResult(parsed)["resultType"]).toBe("complete");
    });

    test("modern ping is method_not_found (removed from 2026-07-28)", async () => {
        // ping was removed from the 2026-07-28 vocabulary; only the legacy era serves it.
        const body = modernRequest("rt2", "ping");
        const resp = await postModern(demoBasicPath, body);
        expect(resp.status).toBe(404);
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32601);
    });

    test("modern resources/list response has resultType=complete", async () => {
        const body = modernRequest("rt3", "resources/list");
        const resp = await postModern(demoBasicPath, body);
        const parsed = await parseJsonRpc(resp);
        expect(rpcResult(parsed)["resultType"]).toBe("complete");
    });

    test("modern tools/list carries the required ttlMs and cacheScope fields", async () => {
        const body = modernRequest("cc1", "tools/list");
        const resp = await post(endpoints.full, body, { ...baseModernHeaders, "Mcp-Method": "tools/list" });
        const result = rpcResult(await parseJsonRpc(resp));
        // CacheableResult: both fields are REQUIRED by the draft on list/read results
        expect(typeof result["ttlMs"]).toBe("number");
        expect(["public", "private"]).toContain(result["cacheScope"]);
    });

    test("modern resources/read carries the required ttlMs and cacheScope fields", async () => {
        const body = modernRequest("cc2", "resources/read", { uri: "mcp2://test/text" });
        const resp = await post(endpoints.full, body, {
            ...baseModernHeaders,
            "Mcp-Method": "resources/read",
            "Mcp-Name": "mcp2://test/text",
        });
        const result = rpcResult(await parseJsonRpc(resp));
        expect(typeof result["ttlMs"]).toBe("number");
        expect(["public", "private"]).toContain(result["cacheScope"]);
    });

    test("modern prompts/list response has resultType=complete", async () => {
        const body = modernRequest("rt4", "prompts/list");
        const resp = await postModern(demoBasicPath, body);
        const parsed = await parseJsonRpc(resp);
        expect(rpcResult(parsed)["resultType"]).toBe("complete");
    });
});

describe("Raw HTTP protocol — HTTP status mapping", () => {
    test("success returns HTTP 200", async () => {
        const body = modernRequest("s1", "tools/list");
        const resp = await postModern(demoBasicPath, body);
        expect(resp.status).toBe(200);
    });

    test("modern method_not_found (-32601) is carried in an HTTP 404 body", async () => {
        const body = modernRequest("s2", "no/such/method");
        const resp = await postModern(demoBasicPath, body);
        expect(resp.status).toBe(404);
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32601);
    });

    test("modern resource_not_found (-32602) is carried in an HTTP 200 body", async () => {
        const body = modernRequest("s3", "resources/read", { uri: "mcp2://test/nonexistent" });
        const resp = await post(demoBasicPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "resources/read",
            "Mcp-Name": "mcp2://test/nonexistent",
        });
        expect(resp.status).toBe(200);
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32602);
    });

    test("header mismatch (-32020) surfaces as HTTP 400", async () => {
        const body = modernRequest("s3b", "tools/list");
        const resp = await post(demoBasicPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "prompts/list",
        });
        expect(resp.status).toBe(400);
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32020);
    });

    test("valid modern request with all required headers returns HTTP 200", async () => {
        const body = modernRequest("s4", "tools/list");
        const resp = await post(demoBasicPath, body, {
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
            "Mcp-Protocol-Version": MODERN_VERSION,
            "Mcp-Method": "tools/list",
        });
        expect(resp.status).toBe(200);
    });

    test("modern request without SSE accept is rejected", async () => {
        const body = modernRequest("s5", "tools/list");
        const resp = await post(demoBasicPath, body, {
            ...baseModernHeaders,
            "Accept": "application/json",
            "Mcp-Method": "tools/list",
        });
        expect(resp.status).toBe(406);
        expect(rpcError(await parseJsonRpc(resp)).code).toBe(-32600);
    });

    test("modern request with non-json content type is rejected", async () => {
        const body = modernRequest("s6", "tools/list");
        const resp = await post(demoBasicPath, body, {
            ...baseModernHeaders,
            "Content-Type": "text/plain",
            "Mcp-Method": "tools/list",
        });
        expect(resp.status).toBe(415);
        expect(rpcError(await parseJsonRpc(resp)).code).toBe(-32600);
    });

    test("OPTIONS preflight returns HTTP 204", async () => {
        const resp = await fetch(getEndpointUrl(demoBasicPath).toString(), {
            method: "OPTIONS",
        });
        expect(resp.status).toBe(204);
    });

    test("GET method returns HTTP 405", async () => {
        const resp = await fetch(getEndpointUrl(demoBasicPath).toString(), {
            method: "GET",
        });
        expect(resp.status).toBe(405);
    });

    test("notification (no id) returns HTTP 202 with empty body", async () => {
        const notification = {
            jsonrpc: "2.0",
            method: "notifications/initialized",
            params: {},
        };
        const resp = await post(demoBasicPath, notification, {
            "Content-Type": "application/json",
            "Accept": "application/json",
        });
        expect(resp.status).toBe(202);
        const text = await resp.text();
        expect(text).toBe("");
    });
});

describe("Raw HTTP protocol — legacy era", () => {
    test.each(LEGACY_VERSIONS)("initialize with %s succeeds and returns server name", async version => {
        const body = {
            jsonrpc: "2.0",
            id: "l1",
            method: "initialize",
            params: {
                protocolVersion: version,
                capabilities: {},
                clientInfo: { name: "raw-legacy-test", version: "1.0.0" },
            },
        };
        const resp = await post(demoBasicPath, body, {
            "Content-Type": "application/json",
            "Accept": "application/json",
        });
        expect(resp.status).toBe(200);
        const parsed = await parseJsonRpc(resp);
        const result = rpcResult(parsed);
        expect(result["protocolVersion"]).toBe(version);
        expect((result["serverInfo"] as { name: string })["name"]).toBeTruthy();
        expect(result).not.toHaveProperty("resultType");
    });

    test("legacy responses never issue a session and inbound session ids are ignored", async () => {
        for (const sessionId of ["session-a", "session-b"]) {
            const resp = await post(demoBasicPath, legacyRequest(`session-${sessionId}`, "ping"), {
                ...baseLegacyHeaders,
                "Mcp-Session-Id": sessionId,
            });
            expect(resp.status).toBe(200);
            expect(resp.headers.get("mcp-session-id")).toBeNull();
            expect(rpcResult(await parseJsonRpc(resp))).toEqual({});
        }
    });

    test("legacy tools/list via initialize does not return resultType", async () => {
        const initBody = {
            jsonrpc: "2.0",
            id: "l2a",
            method: "initialize",
            params: {
                protocolVersion: "2025-11-25",
                capabilities: {},
                clientInfo: { name: "raw-legacy-test", version: "1.0.0" },
            },
        };
        await post(demoBasicPath, initBody, {
            "Content-Type": "application/json",
            "Accept": "application/json",
        });

        const listBody = {
            jsonrpc: "2.0",
            id: "l2b",
            method: "tools/list",
            params: {},
        };
        const resp = await post(demoBasicPath, listBody, {
            "Content-Type": "application/json",
            "Accept": "application/json",
        });
        const parsed = await parseJsonRpc(resp);
        const result = rpcResult(parsed);
        expect(result["resultType"]).toBeUndefined();
        expect(result["tools"]).toBeDefined();
    });

    test("logging/setLevel is method_not_found in legacy era (Logging not implemented)", async () => {
        // Logging is deprecated (SEP-2577) and the stateless runtime can never
        // deliver notifications/message - the SDK does not serve setLevel at all.
        const setLevelBody = {
            jsonrpc: "2.0",
            id: "l3b",
            method: "logging/setLevel",
            params: { level: "debug" },
        };
        const resp = await post(demoBasicPath, setLevelBody, {
            "Content-Type": "application/json",
            "Accept": "application/json",
        });
        expect(resp.status).toBe(200);
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32601);
    });

    test("initialize on a tasks-capable server advertises the 2025-11-25 tasks capability", async () => {
        const body = {
            jsonrpc: "2.0",
            id: "l4",
            method: "initialize",
            params: {
                protocolVersion: "2025-11-25",
                capabilities: {},
                clientInfo: { name: "raw-legacy-test", version: "1.0.0" },
            },
        };
        const resp = await post(endpoints.full, body, {
            "Content-Type": "application/json",
            "Accept": "application/json",
        });
        expect(resp.status).toBe(200);
        const result = rpcResult(await parseJsonRpc(resp));
        const caps = result["capabilities"] as Record<string, unknown>;
        // 2025-11-25 shape: tasks.{list,cancel,requests.tools.call}; the
        // draft's capabilities.extensions key does not exist in the legacy era.
        expect(caps["extensions"]).toBeUndefined();
        const tasks = caps["tasks"] as Record<string, unknown>;
        expect(tasks).toBeDefined();
        expect(tasks["list"]).toEqual({});
        expect(tasks["cancel"]).toEqual({});
        expect(tasks["requests"]).toEqual({ tools: { call: {} } });
    });
});

describe("Raw HTTP protocol — modern demo-basic header mirroring", () => {
    test("echo_sep2243_mirror mirrors Mcp-Param-Message header back as message", async () => {
        const body = modernRequest("dm1", "tools/call", {
            name: "echo_sep2243_mirror",
            arguments: { message: "from header test" },
        });
        const resp = await post(demoBasicPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/call",
            "Mcp-Name": "echo_sep2243_mirror",
            "Mcp-Param-Message": "from header test",
        });
        expect(resp.status).toBe(200);
        const parsed = await parseJsonRpc(resp);
        const result = rpcResult(parsed);
        const content = result["content"] as Array<{ type: string; text: string }>;
        expect(content[0].text).toBe("from header test");
    });

    test("echo_sep2243_mirror with message arg but without Mcp-Param-Message header returns -32020", async () => {
        const body = modernRequest("dm2", "tools/call", {
            name: "echo_sep2243_mirror",
            arguments: { message: "header-required-test" },
        });
        const resp = await post(demoBasicPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/call",
            "Mcp-Name": "echo_sep2243_mirror",
        });
        expect(resp.status).toBe(400);
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32020);
    });

    // The counterpart guard: plain echo declares no x-mcp-header, so a client
    // that has not implemented SEP-2243 mirroring can still call it. Keeping
    // the annotation off this tool is deliberate — see docs/Tools.md.
    test("plain echo needs no Mcp-Param-* header", async () => {
        const body = modernRequest("dm3", "tools/call", { name: "echo", arguments: { message: "no headers here" } });
        const resp = await post(demoBasicPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/call",
            "Mcp-Name": "echo",
        });
        expect(resp.status).toBe(200);
        const result = rpcResult(await parseJsonRpc(resp));
        const content = result["content"] as Array<{ type: string; text: string }>;
        expect(content[0].text).toBe("no headers here");
    });

    test("demo-basic tools/list annotates only echo_sep2243_mirror with x-mcp-header", async () => {
        const resp = await post(demoBasicPath, modernRequest("dm4", "tools/list", {}), {
            ...baseModernHeaders,
            "Mcp-Method": "tools/list",
        });
        const result = rpcResult(await parseJsonRpc(resp));
        const tools = result["tools"] as Array<{ name: string; inputSchema: { properties?: Record<string, Record<string, unknown>> } }>;
        const annotated = tools
            .filter(t => Object.values(t.inputSchema.properties ?? {}).some(p => "x-mcp-header" in p))
            .map(t => t.name);
        expect(annotated).toEqual(["echo_sep2243_mirror"]);
    });
});

describe("Raw HTTP protocol — invalid JSON", () => {
    test("invalid JSON body returns -32700 parse error", async () => {
        const resp = await fetch(getEndpointUrl(demoBasicPath).toString(), {
            method: "POST",
            headers: { "Content-Type": "application/json", "Accept": "application/json" },
            body: "not-json{{{",
        });
        expect(resp.status).toBe(400);
        const parsed = await parseJsonRpc(resp) as Record<string, Record<string, number>>;
        expect(parsed["error"]["code"]).toBe(-32700);
    });

    test("batch (array) body returns -32600 invalid_request", async () => {
        const resp = await fetch(getEndpointUrl(demoBasicPath).toString(), {
            method: "POST",
            headers: { "Content-Type": "application/json", "Accept": "application/json" },
            body: JSON.stringify([
                { jsonrpc: "2.0", id: "b1", method: "ping", params: {} },
            ]),
        });
        expect(resp.status).toBe(400);
        const parsed = await parseJsonRpc(resp) as Record<string, Record<string, number>>;
        expect(parsed["error"]["code"]).toBe(-32600);
    });

    test.each([
        ["method", { jsonrpc: "2.0", id: "n1", method: 42, params: {} }, -32600],
        ["params", { jsonrpc: "2.0", id: "n2", method: "tools/list", params: [] }, -32602],
        ["arguments", {
            jsonrpc: "2.0", id: "n3", method: "tools/call",
            params: { name: "echo", arguments: [] },
        }, -32602],
    ])("rejects non-object/non-string JSON-RPC nodes (%s)", async (_label, body, code) => {
        const resp = await post(demoBasicPath, body as Record<string, unknown>, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/list",
        });
        expect(rpcError(await parseJsonRpc(resp)).code).toBe(code);
    });

    test("media types are matched as exact tokens", async () => {
        const body = modernRequest("m1", "tools/list");
        const badContentType = await post(demoBasicPath, body, {
            ...baseModernHeaders,
            "Content-Type": "application/jsonp",
            "Mcp-Method": "tools/list",
        });
        expect(badContentType.status).toBe(415);

        const badAccept = await post(demoBasicPath, body, {
            ...baseModernHeaders,
            Accept: "application/json, text/event-streaming",
            "Mcp-Method": "tools/list",
        });
        expect(badAccept.status).toBe(406);
    });
});

describe("Raw HTTP protocol — tasks extension (ZCL_MCP2_TEST_FULL)", () => {
    const fullPath = endpoints.full;

    // Helper: call a tool and return the task object from the resultType=task response.
    async function callTaskTool(toolName: string): Promise<{ taskId: string; status: string }> {
        const body = modernRequest(`tk-${toolName}`, "tools/call", { name: toolName }, modernMetaWithTasks());
        const resp = await post(fullPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/call",
            "Mcp-Name": toolName,
        });
        expect(resp.status).toBe(200);
        const parsed = await parseJsonRpc(resp);
        const result = rpcResult(parsed);
        expect(result["resultType"]).toBe("task");
        // Modern CreateTaskResult is flat: task fields at the result root.
        return result as { taskId: string; status: string };
    }

    // Helper: call tasks/get and return the (flat) result object.
    async function tasksGet(taskId: string): Promise<Record<string, unknown>> {
        const body = modernRequest("tg1", "tasks/get", { taskId }, modernMetaWithTasks());
        const resp = await post(fullPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tasks/get",
            "Mcp-Name": taskId,
        });
        expect(resp.status).toBe(200);
        const parsed = await parseJsonRpc(resp);
        const result = rpcResult(parsed);
        expect(result["resultType"]).toBe("complete");
        return result;
    }

    test("tools/call on task_completed returns resultType=task with taskId", async () => {
        const task = await callTaskTool("task_completed");
        expect(task.taskId).toBeTruthy();
        expect(task.status).toBe("working");
    });

    test("tasks/get on completed task returns status=completed with result payload", async () => {
        const task = await callTaskTool("task_completed");
        const result = await tasksGet(task.taskId);
        expect(result["status"]).toBe("completed");
        const payload = result["result"] as Record<string, Array<Record<string, string>>>;
        expect(payload["content"][0]["text"]).toBe("task completed successfully");
    });

    test("tools/call on task_working returns resultType=task with status=working", async () => {
        const task = await callTaskTool("task_working");
        expect(task.taskId).toBeTruthy();
        expect(task.status).toBe("working");
    });

    test("tasks/cancel on working task returns empty complete acknowledgement", async () => {
        const task = await callTaskTool("task_working");
        const body = modernRequest("tc1", "tasks/cancel", { taskId: task.taskId }, modernMetaWithTasks());
        const resp = await post(fullPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tasks/cancel",
            "Mcp-Name": task.taskId,
        });
        expect(resp.status).toBe(200);
        const parsed = await parseJsonRpc(resp);
        const result = rpcResult(parsed);
        expect(result["resultType"]).toBe("complete");
        expect(result["task"]).toBeUndefined();
    });

    test("tasks/get after cancel returns status=cancelled", async () => {
        const task = await callTaskTool("task_working");
        // cancel it
        const cancelBody = modernRequest("tc2", "tasks/cancel", { taskId: task.taskId }, modernMetaWithTasks());
        await post(fullPath, cancelBody, {
            ...baseModernHeaders, "Mcp-Method": "tasks/cancel", "Mcp-Name": task.taskId,
        });
        // now get it
        const result = await tasksGet(task.taskId);
        expect(result["status"]).toBe("cancelled");
    });

    test("task_gated without the tasks extension falls back synchronously (modern)", async () => {
        const body = modernRequest("tg-m1", "tools/call", { name: "task_gated" });
        const resp = await post(fullPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/call",
            "Mcp-Name": "task_gated",
        });
        expect(resp.status).toBe(200);
        const result = rpcResult(await parseJsonRpc(resp));
        expect(result["resultType"]).toBe("complete");
        const content = result["content"] as Array<Record<string, string>>;
        expect(content[0]["text"]).toContain("synchronously");
    });

    test("tools/call without tasks capability returns JSON-RPC error -32021", async () => {
        const body = modernRequest("tnc1", "tools/call", { name: "task_completed" });
        const resp = await post(fullPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/call",
            "Mcp-Name": "task_completed",
        });
        const parsed = await parseJsonRpc(resp);
        const err = rpcError(parsed);
        expect(err.code).toBe(-32021);
        expect(err.message).toContain("io.modelcontextprotocol/tasks");
        // data.requiredCapabilities is a ClientCapabilities-shaped object.
        const errData = (parsed["error"] as Record<string, unknown>)["data"] as Record<string, unknown>;
        const required = errData["requiredCapabilities"] as Record<string, Record<string, unknown>>;
        // Array key form so Jest does not split the dotted extension id on ".".
        expect(required["extensions"]).toHaveProperty(["io.modelcontextprotocol/tasks"]);
    });

    test("all modern tasks methods require the tasks client capability", async () => {
        const task = await callTaskTool("task_working");
        const taskId = task.taskId;
        for (const [method, params] of [
            ["tasks/get", { taskId }],
            ["tasks/update", { taskId, inputResponses: {} }],
            ["tasks/cancel", { taskId }],
        ] as const) {
            const body = modernRequest(`tc-${method}`, method, params);
            const resp = await post(fullPath, body, {
                ...baseModernHeaders,
                "Mcp-Method": method,
                "Mcp-Name": taskId,
            });
            expect(rpcError(await parseJsonRpc(resp)).code).toBe(-32021);
        }
    });
});

describe("Raw HTTP protocol — tasks (legacy era, ZCL_MCP2_TEST_FULL)", () => {
    const fullPath = endpoints.full;

    test("tools/call task_working returns legacy CreateTaskResult shape", async () => {
        const body = legacyRequest("ltw1", "tools/call", { name: "task_working", task: { ttl: 60000 } });
        const resp = await post(fullPath, body, baseLegacyHeaders);
        expect(resp.status).toBe(200);
        const parsed = await parseJsonRpc(resp);
        const result = rpcResult(parsed);
        // legacy: no resultType field
        expect(result["resultType"]).toBeUndefined();
        const task = result["task"] as Record<string, unknown>;
        expect(typeof task["taskId"]).toBe("string");
        expect((task["taskId"] as string).length).toBeGreaterThan(0);
        expect(task["status"]).toBe("working");
        // full legacy Task shape: timestamps + legacy field names
        expect(task["createdAt"]).toBeTruthy();
        expect(task["lastUpdatedAt"]).toBeTruthy();
        expect(task["pollInterval"]).toBe(500);
        expect(task["pollIntervalMs"]).toBeUndefined();
    });

    test("tasks/get returns root-level task fields (legacy shape)", async () => {
        // create a task first
        const callBody = legacyRequest("ltg0", "tools/call", { name: "task_working", task: {} });
        const callResp = await post(fullPath, callBody, baseLegacyHeaders);
        const callParsed = await parseJsonRpc(callResp);
        const taskId = (rpcResult(callParsed)["task"] as Record<string, unknown>)["taskId"] as string;

        const body = legacyRequest("ltg1", "tasks/get", { taskId });
        const resp = await post(fullPath, body, baseLegacyHeaders);
        expect(resp.status).toBe(200);
        const result = rpcResult(await parseJsonRpc(resp));
        // legacy shape: fields at root, not nested under "task"
        expect(typeof result["taskId"]).toBe("string");
        expect(result["status"]).toBeTruthy();
        expect(result["createdAt"]).toBeTruthy();
        expect(result["lastUpdatedAt"]).toBeTruthy();
        // legacy shape has no resultType
        expect(result["resultType"]).toBeUndefined();
    });

    test("tools/call task_completed then tasks/result returns payload", async () => {
        // create and immediately complete a task
        const callBody = legacyRequest("ltc0", "tools/call", { name: "task_completed", task: {} });
        const callResp = await post(fullPath, callBody, baseLegacyHeaders);
        const callParsed = await parseJsonRpc(callResp);
        const taskId = (rpcResult(callParsed)["task"] as Record<string, unknown>)["taskId"] as string;

        const body = legacyRequest("ltr1", "tasks/result", { taskId });
        const resp = await post(fullPath, body, baseLegacyHeaders);
        expect(resp.status).toBe(200);
        const result = rpcResult(await parseJsonRpc(resp));
        const content = result["content"] as Array<Record<string, string>>;
        expect(Array.isArray(content)).toBe(true);
        expect(content[0]["text"]).toContain("task completed");
    });

    test("tasks/list returns tasks array", async () => {
        const body = legacyRequest("ltl1", "tasks/list", {});
        const resp = await post(fullPath, body, baseLegacyHeaders);
        expect(resp.status).toBe(200);
        const result = rpcResult(await parseJsonRpc(resp));
        const tasks = result["tasks"] as Array<Record<string, unknown>>;
        expect(Array.isArray(tasks)).toBe(true);
        if (tasks.length > 0) {
            expect(typeof tasks[0]["taskId"]).toBe("string");
            expect(tasks[0]["status"]).toBeTruthy();
            expect(tasks[0]["pollInterval"]).toBeDefined();
        }
    });

    test("tasks/cancel transitions task to cancelled", async () => {
        const callBody = legacyRequest("lcc0", "tools/call", { name: "task_working", task: {} });
        const callResp = await post(fullPath, callBody, baseLegacyHeaders);
        const callParsed = await parseJsonRpc(callResp);
        const taskId = (rpcResult(callParsed)["task"] as Record<string, unknown>)["taskId"] as string;

        const body = legacyRequest("lcc1", "tasks/cancel", { taskId });
        const resp = await post(fullPath, body, baseLegacyHeaders);
        expect(resp.status).toBe(200);
        const result = rpcResult(await parseJsonRpc(resp));
        expect(result["status"]).toBe("cancelled");
        expect(result["resultType"]).toBeUndefined();
    });

    test("tasks/update is rejected in legacy era with -32600", async () => {
        const body = legacyRequest("ltu1", "tasks/update", { taskId: "0000000000000000000000000000000000000000000000000000000000000000", inputResponses: {} });
        const resp = await post(fullPath, body, baseLegacyHeaders);
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32600);
    });
});

describe("Raw HTTP protocol — legacy tasks 2025-11-25 conformance (ZCL_MCP2_TEST_FULL)", () => {
    const fullPath = endpoints.full;

    async function createLegacyTask(toolName: string): Promise<string> {
        const body = legacyRequest("lc-" + toolName, "tools/call", { name: toolName, task: {} });
        const resp = await post(fullPath, body, baseLegacyHeaders);
        const parsed = await parseJsonRpc(resp);
        return (rpcResult(parsed)["task"] as Record<string, unknown>)["taskId"] as string;
    }

    test("tools/call on a task tool WITHOUT params.task is rejected with -32600", async () => {
        // 2025-11-25: a CreateTaskResult may only answer a task-augmented request.
        const body = legacyRequest("lna1", "tools/call", { name: "task_working" });
        const resp = await post(fullPath, body, baseLegacyHeaders);
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32600);
        expect(rpcError(parsed).message).toContain("params.task");
    });

    test("task_gated without opt-in falls back to a synchronous CallToolResult", async () => {
        const body = legacyRequest("lgf1", "tools/call", { name: "task_gated" });
        const resp = await post(fullPath, body, baseLegacyHeaders);
        expect(resp.status).toBe(200);
        const result = rpcResult(await parseJsonRpc(resp));
        const content = result["content"] as Array<Record<string, string>>;
        expect(content[0]["text"]).toContain("synchronously");
        expect(result["task"]).toBeUndefined();
    });

    test("task_gated with params.task returns a legacy CreateTaskResult", async () => {
        const body = legacyRequest("lgt1", "tools/call", { name: "task_gated", task: {} });
        const resp = await post(fullPath, body, baseLegacyHeaders);
        expect(resp.status).toBe(200);
        const result = rpcResult(await parseJsonRpc(resp));
        const task = result["task"] as Record<string, unknown>;
        expect(typeof task["taskId"]).toBe("string");
    });

    test("tools/list advertises execution.taskSupport on the gated tool", async () => {
        // task_gated sits behind the pagination cursor on page 2? No — page 1.
        const body = legacyRequest("lts1", "tools/list", {});
        const resp = await post(fullPath, body, baseLegacyHeaders);
        const result = rpcResult(await parseJsonRpc(resp));
        const tools = result["tools"] as Array<Record<string, unknown>>;
        const gated = tools.find(t => t["name"] === "task_gated");
        expect(gated).toBeDefined();
        expect((gated!["execution"] as Record<string, unknown>)["taskSupport"]).toBe("optional");
    });

    test("tasks/result on a fail()-ed task returns the stored JSON-RPC error", async () => {
        const taskId = await createLegacyTask("task_fail");
        const body = legacyRequest("lfr1", "tasks/result", { taskId });
        const resp = await post(fullPath, body, baseLegacyHeaders);
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32011);
        expect(rpcError(parsed).message).toContain("deliberate task failure");
    });

    test("tasks/result on a non-terminal task is rejected (stateless cannot block)", async () => {
        const taskId = await createLegacyTask("task_working");
        const body = legacyRequest("lwr1", "tasks/result", { taskId });
        const resp = await post(fullPath, body, baseLegacyHeaders);
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32600);
    });

    test("tasks/result carries the related-task _meta annotation", async () => {
        const taskId = await createLegacyTask("task_completed");
        const body = legacyRequest("lrm1", "tasks/result", { taskId });
        const resp = await post(fullPath, body, baseLegacyHeaders);
        const result = rpcResult(await parseJsonRpc(resp));
        const meta = result["_meta"] as Record<string, unknown>;
        expect(meta).toBeDefined();
        const related = meta["io.modelcontextprotocol/related-task"] as Record<string, unknown>;
        expect(related["taskId"]).toBe(taskId);
    });

    test("tasks/cancel on a completed task is rejected with -32602", async () => {
        const taskId = await createLegacyTask("task_completed");
        const body = legacyRequest("lcx1", "tasks/cancel", { taskId });
        const resp = await post(fullPath, body, baseLegacyHeaders);
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32602);
        expect(rpcError(parsed).message).toContain("terminal");
    });

    test("tasks/cancel on an already-cancelled task is rejected with -32602 (legacy strict)", async () => {
        const taskId = await createLegacyTask("task_working");
        const first = legacyRequest("ldc1", "tasks/cancel", { taskId });
        const firstResp = await post(fullPath, first, baseLegacyHeaders);
        expect(rpcResult(await parseJsonRpc(firstResp))["status"]).toBe("cancelled");

        const second = legacyRequest("ldc2", "tasks/cancel", { taskId });
        const secondResp = await post(fullPath, second, baseLegacyHeaders);
        const parsed = await parseJsonRpc(secondResp);
        expect(rpcError(parsed).code).toBe(-32602);
    });

    test("requested ttl (params.task.ttl) surfaces on tasks/get", async () => {
        // The SDK does not auto-apply the requested ttl; task_working uses the
        // handler default (no ttl -> null). This pins the null-for-unlimited rule.
        const taskId = await createLegacyTask("task_working");
        const body = legacyRequest("lttl1", "tasks/get", { taskId });
        const resp = await post(fullPath, body, baseLegacyHeaders);
        const result = rpcResult(await parseJsonRpc(resp));
        expect(result["ttl"]).toBeNull();
    });
});

describe("Raw HTTP protocol — task status coverage (modern era, ZCL_MCP2_TEST_FULL)", () => {
    const fullPath = endpoints.full;

    async function tasksGet(taskId: string): Promise<Record<string, unknown>> {
        const getBody = modernRequest("ts-get", "tasks/get", { taskId }, modernMetaWithTasks());
        const getResp = await post(fullPath, getBody, {
            ...baseModernHeaders, "Mcp-Method": "tasks/get", "Mcp-Name": taskId,
        });
        expect(getResp.status).toBe(200);
        const result = rpcResult(await parseJsonRpc(getResp));
        expect(result["resultType"]).toBe("complete");
        return result;
    }

    test("task_fail: tasks/get returns status=failed", async () => {
        const body = modernRequest("tf1", "tools/call", { name: "task_fail" }, modernMetaWithTasks());
        const resp = await post(fullPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/call",
            "Mcp-Name": "task_fail",
        });
        const taskId = rpcResult(await parseJsonRpc(resp))["taskId"] as string;

        const result = await tasksGet(taskId);
        expect(result["status"]).toBe("failed");
        // The code passed to zcl_mcp2_tasks=>fail survives persistence — not a generic -32603.
        const errorObj = result["error"] as Record<string, unknown>;
        expect(errorObj["code"]).toBe(-32011);
        expect(errorObj["message"]).toBe("deliberate task failure");
    });

    test("task_input_req: tasks/get returns status=input_required and inputRequests", async () => {
        const body = modernRequest("tir1", "tools/call", { name: "task_input_req" }, modernMetaWithTasks());
        const resp = await post(fullPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/call",
            "Mcp-Name": "task_input_req",
        });
        const taskId = rpcResult(await parseJsonRpc(resp))["taskId"] as string;

        const result = await tasksGet(taskId);
        expect(result["status"]).toBe("input_required");
        const requests = result["inputRequests"] as Record<string, Record<string, unknown>>;
        expect(requests["confirm"]["method"]).toBe("elicitation/create");
        const params = requests["confirm"]["params"] as Record<string, unknown>;
        expect(params["message"]).toBe("Please confirm");
    });

    test("tasks/update acknowledges input and follow-up get sees completion", async () => {
        // Create task in input_required state
        const callBody = modernRequest("tu0", "tools/call", { name: "task_input_req" }, modernMetaWithTasks());
        const callResp = await post(fullPath, callBody, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/call",
            "Mcp-Name": "task_input_req",
        });
        const taskId = rpcResult(await parseJsonRpc(callResp))["taskId"] as string;

        // Send tasks/update with input responses
        const updateBody = modernRequest("tu1", "tasks/update", {
            taskId,
            inputResponses: {
                unknown: { action: "accept" },
                confirm: { action: "accept" },
            },
        }, modernMetaWithTasks());
        const updateResp = await post(fullPath, updateBody, {
            ...baseModernHeaders, "Mcp-Method": "tasks/update", "Mcp-Name": taskId,
        });
        expect(updateResp.status).toBe(200);
        const updateResult = rpcResult(await parseJsonRpc(updateResp));
        expect(updateResult["resultType"]).toBe("complete");
        expect(updateResult["task"]).toBeUndefined();

        const getResult = await tasksGet(taskId);
        expect(getResult["status"]).toBe("completed");
    });
});

describe("Raw HTTP protocol — modern era unrouted methods", () => {
    const fullPath = endpoints.full;

    // Unrouted methods are method_not_found (-32601), carried in a 404 body.
    test("tasks/list in modern era returns -32601 in a 404 body", async () => {
        const body = modernRequest("mur1", "tasks/list", {});
        const resp = await post(fullPath, body, { ...baseModernHeaders, "Mcp-Method": "tasks/list" });
        expect(resp.status).toBe(404);
        expect(rpcError(await parseJsonRpc(resp)).code).toBe(-32601);
    });

    test("tasks/result in modern era returns -32601 in a 404 body", async () => {
        const body = modernRequest("mur2", "tasks/result", { taskId: "0000000000000000000000000000000000000000000000000000000000000000" });
        const resp = await post(fullPath, body, { ...baseModernHeaders, "Mcp-Method": "tasks/result" });
        expect(resp.status).toBe(404);
        expect(rpcError(await parseJsonRpc(resp)).code).toBe(-32601);
    });

    // logging/setLevel was removed from the 2026 draft (replaced by _meta logLevel),
    // so the modern dispatcher no longer routes it.
    test("logging/setLevel in modern era is method_not_found (-32601)", async () => {
        const body = modernRequest("mur3", "logging/setLevel", { level: "debug" });
        const resp = await post(fullPath, body, { ...baseModernHeaders, "Mcp-Method": "logging/setLevel" });
        expect(resp.status).toBe(404);
        expect(rpcError(await parseJsonRpc(resp)).code).toBe(-32601);
    });
});

describe("Raw HTTP protocol — protocol conformance fixes", () => {
    const demoPath = endpoints.demoBasic;

    // Fix 1: HTTP version mismatch — legacy header + modern _meta must return -32020
    test("legacy Mcp-Protocol-Version header with modern _meta body returns -32020", async () => {
        const legacyHeader = LEGACY_VERSIONS[0];
        const body = modernRequest("vmm1", "tools/list");
        const resp = await post(demoPath, body, {
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
            "Mcp-Protocol-Version": legacyHeader,
            "Mcp-Method": "tools/list",
        });
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32020);
    });

    // Fix 3: JSON-RPC null id must return -32600 InvalidRequest
    test("null JSON-RPC id returns -32600", async () => {
        const body = {
            jsonrpc: "2.0",
            id: null,
            method: "tools/list",
            params: { _meta: {
                "io.modelcontextprotocol/protocolVersion": MODERN_VERSION,
                "io.modelcontextprotocol/clientInfo": { name: "test", version: "1.0" },
                "io.modelcontextprotocol/clientCapabilities": {},
            }},
        };
        const resp = await post(demoPath, body, { ...baseModernHeaders, "Mcp-Method": "tools/list" });
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32600);
    });

    test("object JSON-RPC id returns -32600", async () => {
        const body = {
            jsonrpc: "2.0",
            id: { nested: true },
            method: "tools/list",
            params: { _meta: {
                "io.modelcontextprotocol/protocolVersion": MODERN_VERSION,
                "io.modelcontextprotocol/clientInfo": { name: "test", version: "1.0" },
                "io.modelcontextprotocol/clientCapabilities": {},
            }},
        };
        const resp = await post(demoPath, body, { ...baseModernHeaders, "Mcp-Method": "tools/list" });
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32600);
    });

    test("empty string JSON-RPC id is echoed", async () => {
        const body = modernRequest("", "tools/list");
        const resp = await post(demoPath, body, { ...baseModernHeaders, "Mcp-Method": "tools/list" });
        expect(resp.status).toBe(200);
        const parsed = await parseJsonRpc(resp);
        expect(parsed["id"]).toBe("");
    });

    test("fractional numeric JSON-RPC id returns -32600", async () => {
        const body = {
            jsonrpc: "2.0",
            id: 1.5,
            method: "tools/list",
            params: { _meta: {
                "io.modelcontextprotocol/protocolVersion": MODERN_VERSION,
                "io.modelcontextprotocol/clientInfo": { name: "test", version: "1.0" },
                "io.modelcontextprotocol/clientCapabilities": {},
            }},
        };
        const resp = await post(demoPath, body, { ...baseModernHeaders, "Mcp-Method": "tools/list" });
        expect(resp.status).toBe(400);
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32600);
    });

    // Fix 6: UnsupportedProtocolVersion error must include structured data
    test("unsupported version error carries structured data with requested and supported fields", async () => {
        const body = modernRequest("uvd1", "tools/list", {}, {
            "io.modelcontextprotocol/protocolVersion": "2099-01-01",
            "io.modelcontextprotocol/clientInfo": { name: "test", version: "1.0" },
            "io.modelcontextprotocol/clientCapabilities": {},
        });
        const resp = await post(demoPath, body, {
            ...baseModernHeaders,
            "Mcp-Protocol-Version": "2099-01-01",
            "Mcp-Method": "tools/list",
        });
        const parsed = await parseJsonRpc(resp);
        const err = rpcError(parsed);
        expect(err.code).toBe(-32022);
        const errData = (parsed["error"] as Record<string, unknown>)["data"] as Record<string, unknown>;
        expect(errData["requested"]).toBe("2099-01-01");
        expect(Array.isArray(errData["supported"])).toBe(true);
        const supported = errData["supported"] as string[];
        expect(supported).toContain("2026-07-28");
        expect(supported).toContain("2025-11-25");
    });

    // Fix 2: server/discover now requires valid _meta like all other modern methods
    test("server/discover without _meta returns -32602", async () => {
        const body = { jsonrpc: "2.0", id: "disc1", method: "server/discover", params: {} };
        const resp = await post(demoPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "server/discover",
        });
        expect(resp.status).toBe(400);
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32602);
    });

    test("server/discover with valid _meta succeeds", async () => {
        const body = modernRequest("disc2", "server/discover");
        const resp = await post(demoPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "server/discover",
        });
        const parsed = await parseJsonRpc(resp);
        expect(rpcResult(parsed)).toBeDefined();
        expect(rpcResult(parsed)["resultType"]).toBe("complete");
    });

    // SEP-2243 defines exactly one header encoding (the =?base64?...?= sentinel).
    // There is no percent-encoding: %XX sequences are literal bytes and must
    // compare byte-for-byte with the body value.
    test("percent-encoded Mcp-Name does NOT match the plain body URI (-32020)", async () => {
        const body = modernRequest("pct1", "resources/read", { uri: "mcp2://test/text" });
        const resp = await post(endpoints.full, body, {
            ...baseModernHeaders,
            "Mcp-Method": "resources/read",
            "Mcp-Name": "mcp2%3A%2F%2Ftest%2Ftext",
        });
        expect(resp.status).toBe(400);
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32020);
    });

    test("URI containing literal %XX matches when header carries the same bytes", async () => {
        // The full server echoes any mcp2://test/{name} URI; 'my%20doc' must
        // survive untouched - a percent-decoding server would corrupt it.
        const uri = "mcp2://test/my%20doc";
        const body = modernRequest("pct2", "resources/read", { uri });
        const resp = await post(endpoints.full, body, {
            ...baseModernHeaders,
            "Mcp-Method": "resources/read",
            "Mcp-Name": uri,
        });
        expect(resp.status).toBe(200);
        const parsed = await parseJsonRpc(resp);
        expect(parsed["error"]).toBeUndefined();
        const contents = rpcResult(parsed)["contents"] as Array<Record<string, string>>;
        expect(contents[0]["text"]).toBe("my%20doc");
    });
});

describe("Raw HTTP protocol — MRTR/input_required capability enforcement", () => {
    const fullPath = endpoints.full;

    test("mrtr_test without sampling capability returns -32021 (missing_client_cap)", async () => {
        // Framework must reject input_required when the required client capability is absent.
        const body = modernRequest("mrtr1", "tools/call", { name: "mrtr_test", arguments: {} });
        const resp = await post(fullPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/call",
            "Mcp-Name": "mrtr_test",
        });
        const parsed = await parseJsonRpc(resp);
        const err = rpcError(parsed);
        expect(err.code).toBe(-32021);
        // data.requiredCapabilities is a ClientCapabilities-shaped object.
        const errData = (parsed["error"] as Record<string, unknown>)["data"] as Record<string, unknown>;
        expect(errData["requiredCapabilities"]).toHaveProperty("sampling");
    });

    test("mrtr_test with sampling capability returns resultType=input_required", async () => {
        const body = modernRequest("mrtr2", "tools/call", { name: "mrtr_test", arguments: {} }, modernMetaWithSampling());
        const resp = await post(fullPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/call",
            "Mcp-Name": "mrtr_test",
        });
        expect(resp.status).toBe(200);
        const parsed = await parseJsonRpc(resp);
        const result = rpcResult(parsed);
        expect(result["resultType"]).toBe("input_required");
        expect(result["requestState"]).toBe("mrtr-state-1");
        const inputRequests = result["inputRequests"] as Record<string, Record<string, string>>;
        expect(inputRequests["sample"]["method"]).toBe("sampling/createMessage");
    });
});

describe("Raw HTTP protocol — _meta helpers (ZCL_MCP2_TEST_FULL meta_echo)", () => {
    const fullPath = endpoints.full;

    test("logLevel and trace context from _meta reach the handler via typed getters", async () => {
        const body = modernRequest("me1", "tools/call", { name: "meta_echo" }, {
            "io.modelcontextprotocol/protocolVersion": MODERN_VERSION,
            "io.modelcontextprotocol/clientInfo": { name: "raw-mcp2-test", version: "1.0.0" },
            "io.modelcontextprotocol/clientCapabilities": {},
            "io.modelcontextprotocol/logLevel": "debug",
            "traceparent": "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
            "tracestate": "vendor=x",
        });
        const resp = await post(fullPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/call",
            "Mcp-Name": "meta_echo",
        });
        expect(resp.status).toBe(200);
        const result = rpcResult(await parseJsonRpc(resp));
        const text = (result["content"] as Array<{ text: string }>)[0].text;
        expect(text).toContain("level=debug");
        expect(text).toContain("trace=00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01");
        expect(text).toContain("state=vendor=x");
    });

    test("absent logLevel and trace context read as empty", async () => {
        const body = modernRequest("me2", "tools/call", { name: "meta_echo" });
        const resp = await post(fullPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/call",
            "Mcp-Name": "meta_echo",
        });
        expect(resp.status).toBe(200);
        const result = rpcResult(await parseJsonRpc(resp));
        const text = (result["content"] as Array<{ text: string }>)[0].text;
        expect(text).toBe("level=;trace=;state=");
    });
});

describe("Raw HTTP protocol — start_task helper (demo-wf background_report)", () => {
    const wfPath = endpoints.demoWf;

    test("background_report starts a task and tasks/get returns the completed payload", async () => {
        const callBody = modernRequest("bg1", "tools/call", { name: "background_report" }, modernMetaWithTasks());
        const callResp = await post(wfPath, callBody, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/call",
            "Mcp-Name": "background_report",
        });
        expect(callResp.status).toBe(200);
        const callResult = rpcResult(await parseJsonRpc(callResp));
        expect(callResult["resultType"]).toBe("task");
        // Modern CreateTaskResult is flat.
        expect(callResult["status"]).toBe("working");
        expect(callResult["statusMessage"]).toBe("report queued");
        expect(callResult["pollIntervalMs"]).toBe(1000);
        const taskId = callResult["taskId"] as string;

        // background_report schedules a real ~15s SM37 job (see
        // zcl_mcp2_demo_wf's tool description) - poll at the advertised
        // pollIntervalMs until it leaves the "working" state instead of
        // asserting completion immediately after task creation.
        const getBody = modernRequest("bg2", "tasks/get", { taskId }, modernMetaWithTasks());
        let getResult: Record<string, unknown> = {};
        for (let attempt = 0; attempt < 25; attempt++) {
            const getResp = await post(wfPath, getBody, {
                ...baseModernHeaders, "Mcp-Method": "tasks/get", "Mcp-Name": taskId,
            });
            getResult = rpcResult(await parseJsonRpc(getResp));
            if (getResult["status"] !== "working") break;
            await new Promise(resolve => setTimeout(resolve, 1000));
        }
        expect(getResult["status"]).toBe("completed");
        const payload = getResult["result"] as Record<string, Array<Record<string, string>>>;
        expect(payload["content"][0]["text"]).toContain("Report finished");
    });
});

describe("Raw HTTP protocol — URL-mode elicitation (ZCL_MCP2_TEST_FULL)", () => {
    const fullPath = endpoints.full;

    test("url_elicit with elicitation.url returns a spec-shaped URL input request", async () => {
        const body = modernRequest("ue1", "tools/call", { name: "url_elicit", arguments: {} }, modernMetaWithElicitationUrl());
        const resp = await post(fullPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/call",
            "Mcp-Name": "url_elicit",
        });
        expect(resp.status).toBe(200);
        const result = rpcResult(await parseJsonRpc(resp));
        expect(result["resultType"]).toBe("input_required");
        expect(result["requestState"]).toBe("url-elicit-state-1");
        const auth = (result["inputRequests"] as Record<string, Record<string, unknown>>)["auth"];
        expect(auth["method"]).toBe("elicitation/create");
        const params = auth["params"] as Record<string, unknown>;
        expect(params["mode"]).toBe("url");
        expect(params["url"]).toBe("https://example.com/authorize");
        expect(params["message"]).toBeTruthy();
        // elicitationId was removed from the 2026-07-28 draft - must not be emitted.
        expect(params["elicitationId"]).toBeUndefined();
    });

    test("url_elicit with form-only elicitation capability falls back to text", async () => {
        // {elicitation:{}} means implicit form mode; URL mode is never implicit.
        const body = modernRequest("ue2", "tools/call", { name: "url_elicit", arguments: {} }, modernMetaWithElicitation());
        const resp = await post(fullPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/call",
            "Mcp-Name": "url_elicit",
        });
        expect(resp.status).toBe(200);
        const result = rpcResult(await parseJsonRpc(resp));
        expect(result["resultType"]).toBe("complete");
        const content = result["content"] as Array<{ text: string }>;
        expect(content[0].text).toContain("elicitation.url");
    });

    test("ungated URL-mode elicitation with form-only capability is rejected by dispatcher", async () => {
        const body = modernRequest("ue2b", "tools/call", { name: "url_elicit_ungated", arguments: {} }, modernMetaWithElicitation());
        const resp = await post(fullPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/call",
            "Mcp-Name": "url_elicit_ungated",
        });
        expect(resp.status).toBe(400);
        const parsed = await parseJsonRpc(resp);
        const err = rpcError(parsed);
        expect(err.code).toBe(-32021);
        // data.requiredCapabilities is a ClientCapabilities-shaped object:
        // { elicitation: { url: {} } } — the dotted path navigates the nesting.
        const errData = (parsed["error"] as Record<string, unknown>)["data"] as Record<string, unknown>;
        expect(errData["requiredCapabilities"]).toHaveProperty("elicitation.url");
    });

    test("url_elicit retry with requestState completes", async () => {
        const body = modernRequest("ue3", "tools/call", {
            name: "url_elicit",
            arguments: {},
            requestState: "url-elicit-state-1",
        }, modernMetaWithElicitationUrl());
        const resp = await post(fullPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/call",
            "Mcp-Name": "url_elicit",
        });
        expect(resp.status).toBe(200);
        const result = rpcResult(await parseJsonRpc(resp));
        expect(result["resultType"]).toBe("complete");
        const content = result["content"] as Array<{ text: string }>;
        expect(content[0].text).toContain("url-elicit-state-1");
    });
});

describe("Raw HTTP protocol — JSON-RPC id type preservation", () => {
    const demoPath = endpoints.demoBasic;

    // The id must be echoed with the exact wire type the client sent, so the
    // client can correlate the response. A numeric-looking string id must NOT
    // be coerced to a number, and vice versa.
    test("numeric id is echoed as a JSON number", async () => {
        const body = { jsonrpc: "2.0", id: 42, method: "ping", params: {} };
        const resp = await post(demoPath, body, baseLegacyHeaders);
        const parsed = await parseJsonRpc(resp);
        expect(typeof parsed["id"]).toBe("number");
        expect(parsed["id"]).toBe(42);
    });

    test("numeric-looking string id is echoed as a JSON string", async () => {
        const body = { jsonrpc: "2.0", id: "123", method: "ping", params: {} };
        const resp = await post(demoPath, body, baseLegacyHeaders);
        const parsed = await parseJsonRpc(resp);
        expect(typeof parsed["id"]).toBe("string");
        expect(parsed["id"]).toBe("123");
    });

    test("non-numeric string id is echoed as a JSON string", async () => {
        const body = { jsonrpc: "2.0", id: "req-abc", method: "ping", params: {} };
        const resp = await post(demoPath, body, baseLegacyHeaders);
        const parsed = await parseJsonRpc(resp);
        expect(typeof parsed["id"]).toBe("string");
        expect(parsed["id"]).toBe("req-abc");
    });

    test("large numeric id beyond 32-bit range is preserved as a number", async () => {
        // 9007199254740991 = 2^53-1, exactly representable; the old CONV i path
        // would have overflowed and flipped this to a string.
        const body = { jsonrpc: "2.0", id: 9007199254740991, method: "ping", params: {} };
        const resp = await post(demoPath, body, baseLegacyHeaders);
        const parsed = await parseJsonRpc(resp);
        expect(typeof parsed["id"]).toBe("number");
        expect(parsed["id"]).toBe(9007199254740991);
    });

    test("numeric id is preserved as a number on an error response", async () => {
        const body = { jsonrpc: "2.0", id: 7, method: "no/such/method", params: {} };
        const resp = await post(demoPath, body, baseLegacyHeaders);
        const parsed = await parseJsonRpc(resp);
        expect(typeof parsed["id"]).toBe("number");
        expect(parsed["id"]).toBe(7);
        expect(rpcError(parsed).code).toBe(-32601);
    });
});

describe("Raw HTTP protocol — legacy JSON-RPC errors ride in a 200 body", () => {
    const demoPath = endpoints.demoBasic;

    // Downward compatibility: legacy Streamable HTTP clients expect a JSON-RPC
    // error as HTTP 200 with the error in the body, not a transport-level non-2xx.
    test("legacy unknown method returns -32601 in a 200 body", async () => {
        const body = legacyRequest("le1", "no/such/method");
        const resp = await post(demoPath, body, baseLegacyHeaders);
        expect(resp.status).toBe(200);
        expect(rpcError(await parseJsonRpc(resp)).code).toBe(-32601);
    });
});
