import { endpoints } from "../config.js";
import {
    baseLegacyHeaders,
    legacyRequest,
    modernRequest,
    post,
    postModern,
    parseJsonRpc,
    rpcError,
    rpcResult,
} from "../helpers/rawHttp.js";

// ZCL_MCP2_TEST_AUTH is registered twice and redefines check_authorization to
// grant only the ALLOWED registration. One implementation therefore covers the
// grant path, the denial path, and the fact that the routed SERVER path segment
// actually reaches the hook.
describe("Endpoint authorization — check_authorization", () => {
    test("denied endpoint answers HTTP 403 with a generic JSON-RPC error", async () => {
        const resp = await post(
            endpoints.denied,
            legacyRequest("a1", "initialize", {
                protocolVersion: "2025-11-25",
                clientInfo: { name: "raw-mcp2-test", version: "1.0.0" },
                capabilities: {},
            }),
            baseLegacyHeaders,
        );

        expect(resp.status).toBe(403);
        const parsed = await parseJsonRpc(resp);
        expect(rpcError(parsed).code).toBe(-32600);
        // The server must not leak why access was refused.
        expect(rpcError(parsed).message).toBe("Not authorized for this MCP server");
    });

    test("the same class grants the ALLOWED registration", async () => {
        const resp = await post(
            endpoints.allowed,
            legacyRequest("a2", "initialize", {
                protocolVersion: "2025-11-25",
                clientInfo: { name: "raw-mcp2-test", version: "1.0.0" },
                capabilities: {},
            }),
            baseLegacyHeaders,
        );

        expect(resp.status).toBe(200);
        expect(rpcResult(await parseJsonRpc(resp))["serverInfo"]).toBeDefined();
    });

    // The check runs before the body is parsed, so it must block every method —
    // not just the ones a handler would serve. If it ever moves after dispatch,
    // an unauthorized caller could enumerate the tool catalog.
    test("denial blocks tools/list, not just initialize", async () => {
        const resp = await post(
            endpoints.denied,
            legacyRequest("a3", "tools/list"),
            baseLegacyHeaders,
        );

        expect(resp.status).toBe(403);
        expect(rpcError(await parseJsonRpc(resp)).code).toBe(-32600);
    });

    test("denial blocks tools/call, so no handler runs", async () => {
        const resp = await post(
            endpoints.denied,
            legacyRequest("a4", "tools/call", { name: "whoami", arguments: {} }),
            baseLegacyHeaders,
        );

        expect(resp.status).toBe(403);
    });

    test("denial blocks modern server/discover", async () => {
        const resp = await postModern(endpoints.denied, modernRequest("a5", "server/discover"));

        expect(resp.status).toBe(403);
        expect(rpcError(await parseJsonRpc(resp)).code).toBe(-32600);
    });

    test("granted endpoint still serves a tool call end to end", async () => {
        const resp = await post(
            endpoints.allowed,
            legacyRequest("a6", "tools/call", { name: "whoami", arguments: {} }),
            baseLegacyHeaders,
        );

        expect(resp.status).toBe(200);
        const content = rpcResult(await parseJsonRpc(resp))["content"] as Array<Record<string, unknown>>;
        expect(content[0]["text"]).toBe("authorized: mcp2-test-auth tool: whoami");
    });

    // A missing registration must stay a 404: an unauthorized caller should not
    // be able to tell registered servers from unregistered ones.
    test("unknown server is 404, not 403", async () => {
        const resp = await post(
            "/TEST/NOSUCHSERVER",
            legacyRequest("a7", "tools/list"),
            baseLegacyHeaders,
        );

        expect(resp.status).toBe(404);
    });
});
