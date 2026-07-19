import { getEndpointUrl } from "../config.js";

export const MODERN_VERSION = "2026-07-28";
export const LEGACY_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"] as const;

type JsonObject = Record<string, unknown>;

export const baseModernHeaders = {
    "Content-Type": "application/json",
    "Accept": "application/json, text/event-stream",
    "Mcp-Protocol-Version": MODERN_VERSION,
} as const;

export const baseLegacyHeaders: Record<string, string> = {
    "Content-Type": "application/json",
    "Accept": "application/json",
    "Mcp-Protocol-Version": LEGACY_VERSIONS[0],
};

export function legacyRequest(id: string, method: string, params: JsonObject = {}): JsonObject {
    return { jsonrpc: "2.0", id, method, params };
}

export function modernMeta(extras: JsonObject = {}): JsonObject {
    return {
        "io.modelcontextprotocol/protocolVersion": MODERN_VERSION,
        "io.modelcontextprotocol/clientInfo": { name: "raw-mcp2-test", version: "1.0.0" },
        "io.modelcontextprotocol/clientCapabilities": {},
        ...extras,
    };
}

export function modernMetaWithElicitation(): JsonObject {
    return {
        "io.modelcontextprotocol/protocolVersion": MODERN_VERSION,
        "io.modelcontextprotocol/clientInfo": { name: "raw-mcp2-test", version: "1.0.0" },
        "io.modelcontextprotocol/clientCapabilities": { elicitation: {} },
    };
}

export function modernMetaWithElicitationUrl(): JsonObject {
    return {
        "io.modelcontextprotocol/protocolVersion": MODERN_VERSION,
        "io.modelcontextprotocol/clientInfo": { name: "raw-mcp2-test", version: "1.0.0" },
        "io.modelcontextprotocol/clientCapabilities": { elicitation: { url: {} } },
    };
}

export function modernMetaWithSampling(): JsonObject {
    return {
        "io.modelcontextprotocol/protocolVersion": MODERN_VERSION,
        "io.modelcontextprotocol/clientInfo": { name: "raw-mcp2-test", version: "1.0.0" },
        "io.modelcontextprotocol/clientCapabilities": { sampling: {} },
    };
}

export function modernMetaWithTasks(): JsonObject {
    return {
        "io.modelcontextprotocol/protocolVersion": MODERN_VERSION,
        "io.modelcontextprotocol/clientInfo": { name: "raw-mcp2-test", version: "1.0.0" },
        "io.modelcontextprotocol/clientCapabilities": {
            extensions: { "io.modelcontextprotocol/tasks": {} },
        },
    };
}

export function modernRequest(
    id: string,
    method: string,
    params: JsonObject = {},
    metaOverride?: JsonObject,
): JsonObject {
    return {
        jsonrpc: "2.0",
        id,
        method,
        params: { ...params, _meta: metaOverride ?? modernMeta() },
    };
}

export function mirroredHeaders(
    body: JsonObject,
    extra: Record<string, string> = {},
): Record<string, string> {
    const headers: Record<string, string> = { ...baseModernHeaders, ...extra };

    if (typeof body.method === "string" && !("Mcp-Method" in extra)) {
        headers["Mcp-Method"] = body.method;
    }

    const params = body.params as JsonObject | undefined;
    if (params && !("Mcp-Name" in extra)) {
        if (
            (body.method === "tools/call" || body.method === "prompts/get") &&
            typeof params["name"] === "string"
        ) {
            headers["Mcp-Name"] = params["name"] as string;
        } else if (body.method === "resources/read" && typeof params["uri"] === "string") {
            headers["Mcp-Name"] = params["uri"] as string;
        } else if (
            (body.method === "tasks/get" ||
                body.method === "tasks/update" ||
                body.method === "tasks/cancel") &&
            typeof params["taskId"] === "string"
        ) {
            headers["Mcp-Name"] = params["taskId"] as string;
        }
    }

    return headers;
}

export async function post(
    serverPath: string,
    body: JsonObject,
    headers: Record<string, string> = {},
): Promise<Response> {
    return fetch(getEndpointUrl(serverPath).toString(), {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json, text/event-stream", ...headers },
        body: JSON.stringify(body),
    });
}

export async function postModern(
    serverPath: string,
    body: JsonObject,
    extraHeaders: Record<string, string> = {},
): Promise<Response> {
    return post(serverPath, body, mirroredHeaders(body, extraHeaders));
}

export async function parseJsonRpc(resp: Response): Promise<JsonObject> {
    return resp.json() as Promise<JsonObject>;
}

export function rpcError(parsed: JsonObject): { code: number; message: string } {
    const err = (parsed as Record<string, Record<string, unknown>>)["error"];
    return { code: err["code"] as number, message: err["message"] as string };
}

export function rpcResult(parsed: JsonObject): JsonObject {
    return (parsed as Record<string, JsonObject>)["result"];
}
