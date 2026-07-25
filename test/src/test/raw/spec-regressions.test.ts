import { endpoints } from "../config.js";
import {
    baseLegacyHeaders,
    baseModernHeaders,
    legacyRequest,
    modernMetaWithElicitation,
    modernMetaWithTasks,
    modernRequest,
    parseJsonRpc,
    post,
    postModern,
    rpcError,
    rpcResult,
} from "../helpers/rawHttp.js";

type JsonObject = Record<string, unknown>;

const fullPath = endpoints.full;

async function createModernTask(toolName: string, id: string): Promise<string> {
    const body = modernRequest(id, "tools/call", { name: toolName }, modernMetaWithTasks());
    const response = await post(fullPath, body, {
        ...baseModernHeaders,
        "Mcp-Method": "tools/call",
        "Mcp-Name": toolName,
    });
    const parsed = await parseJsonRpc(response);
    expect(parsed["error"]).toBeUndefined();
    const taskId = rpcResult(parsed)["taskId"];
    expect(typeof taskId).toBe("string");
    return taskId as string;
}

async function getModernTask(taskId: string, id: string): Promise<JsonObject> {
    const body = modernRequest(id, "tasks/get", { taskId }, modernMetaWithTasks());
    const response = await post(fullPath, body, {
        ...baseModernHeaders,
        "Mcp-Method": "tasks/get",
        "Mcp-Name": taskId,
    });
    return rpcResult(await parseJsonRpc(response));
}

describe("Spec regressions — error and catalog semantics", () => {
    test("the deliberately malformed dup_hdr fixture is not advertised", async () => {
        const response = await postModern(fullPath, modernRequest("catalog-invalid", "tools/list"));
        const tools = rpcResult(await parseJsonRpc(response))["tools"] as Array<JsonObject>;
        expect(tools.map(tool => tool["name"])).not.toContain("dup_hdr");
    });

    test("an explicitly present empty mirrored string header is valid", async () => {
        const body = modernRequest("empty-header", "tools/call", {
            name: "echo",
            arguments: { message: "" },
        });
        const response = await post(fullPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/call",
            "Mcp-Name": "echo",
            "Mcp-Param-Message": "",
        });
        expect(response.status).toBe(200);
        const parsed = await parseJsonRpc(response);
        expect(parsed["error"]).toBeUndefined();
        const content = rpcResult(parsed)["content"] as Array<JsonObject>;
        expect(content[0]).toMatchObject({ type: "text", text: "" });
    });

    test("a non-object Tasks extension declaration is invalid params", async () => {
        const body = modernRequest("bad-task-capability", "tools/call", { name: "task_working" }, {
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
            "io.modelcontextprotocol/clientInfo": { name: "raw-mcp2-test", version: "1.0.0" },
            "io.modelcontextprotocol/clientCapabilities": {
                extensions: { "io.modelcontextprotocol/tasks": false },
            },
        });
        const response = await post(fullPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/call",
            "Mcp-Name": "task_working",
        });
        expect(response.status).toBe(400);
        expect(rpcError(await parseJsonRpc(response)).code).toBe(-32602);
    });
});

describe("Spec regressions — method parameter validation", () => {
    test.each([
        {
            name: "prompts/get rejects non-string prompt arguments",
            body: modernRequest("bad-prompt-arg", "prompts/get", {
                name: "with_args",
                arguments: { topic: 123 },
            }),
            headers: { "Mcp-Method": "prompts/get", "Mcp-Name": "with_args" },
        },
        {
            name: "resources/read rejects a non-string requestState",
            body: modernRequest("bad-resource-state", "resources/read", {
                uri: "mcp2://test/text",
                requestState: 123,
            }),
            headers: { "Mcp-Method": "resources/read", "Mcp-Name": "mcp2://test/text" },
        },
        {
            name: "tools/call rejects non-object inputResponses",
            body: modernRequest("bad-tool-responses", "tools/call", {
                name: "echo",
                arguments: {},
                inputResponses: [],
            }),
            headers: { "Mcp-Method": "tools/call", "Mcp-Name": "echo" },
        },
    ])("$name", async ({ body, headers }) => {
        const response = await post(fullPath, body, { ...baseModernHeaders, ...headers });
        expect(await parseJsonRpc(response)).toMatchObject({ error: { code: -32602 } });
    });

    test("prompts/get rejects omission of an advertised required argument", async () => {
        const body = modernRequest("missing-prompt-topic", "prompts/get", {
            name: "with_args",
            arguments: { style: "brief" },
        });
        const response = await post(fullPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "prompts/get",
            "Mcp-Name": "with_args",
        });
        expect(await parseJsonRpc(response)).toMatchObject({ error: { code: -32602 } });
    });
});

describe("Spec regressions — modern Tasks extension", () => {
    test("matching lowercase taskId body and Mcp-Name values are accepted exactly", async () => {
        const taskId = await createModernTask("task_working", "lower-task-create");
        const lowercaseTaskId = taskId.toLowerCase();
        const body = modernRequest("lower-task-get", "tasks/get", {
            taskId: lowercaseTaskId,
        }, modernMetaWithTasks());
        const response = await post(fullPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tasks/get",
            "Mcp-Name": lowercaseTaskId,
        });
        expect(response.status).toBe(200);
        expect(rpcResult(await parseJsonRpc(response))["taskId"]).toBe(taskId);
    });

    // The ext-tasks spec makes Mcp-Name a client MUST on tasks/* for routing
    // affinity, but puts no rejection duty on the server, and the core "required
    // standard header" rule covers tools/call, prompts/get and resources/read
    // only. mcp2 keeps task state in ZMCP2_TASKS, so any app server can answer
    // any tasks/* request: an absent header is accepted, a wrong one is not.
    test("tasks/get without Mcp-Name is accepted", async () => {
        const taskId = await createModernTask("task_working", "no-name-hdr-create");
        const body = modernRequest("no-name-hdr-get", "tasks/get", { taskId }, modernMetaWithTasks());
        const response = await post(fullPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tasks/get",
        });
        expect(response.status).toBe(200);
        expect(rpcResult(await parseJsonRpc(response))["taskId"]).toBe(taskId);
    });

    test("tasks/get with a mismatched Mcp-Name is still rejected", async () => {
        const taskId = await createModernTask("task_working", "bad-name-hdr-create");
        const body = modernRequest("bad-name-hdr-get", "tasks/get", { taskId }, modernMetaWithTasks());
        const response = await post(fullPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tasks/get",
            "Mcp-Name": "00000000000000000000000000000000",
        });
        expect(response.status).toBe(400);
        expect(rpcError(await parseJsonRpc(response)).code).toBe(-32020);
    });

    test("a tool-level isError result completes rather than fails a modern task", async () => {
        const taskId = await createModernTask("task_error_result", "task-error-create");
        const task = await getModernTask(taskId, "task-error-get");
        expect(task["status"]).toBe("completed");
        expect(task["error"]).toBeUndefined();
        expect(task["result"]).toMatchObject({ isError: true });
    });

    test("the same tool-level isError result remains failed under stable legacy Tasks", async () => {
        const createBody = legacyRequest("legacy-task-error-create", "tools/call", {
            name: "task_error_result",
            task: {},
        });
        const createResponse = await post(fullPath, createBody, baseLegacyHeaders);
        const createParsed = await parseJsonRpc(createResponse);
        expect(createParsed["error"]).toBeUndefined();
        const taskId = (rpcResult(createParsed)["task"] as JsonObject)["taskId"] as string;

        const getResponse = await post(
            fullPath,
            legacyRequest("legacy-task-error-get", "tasks/get", { taskId }),
            baseLegacyHeaders,
        );
        expect(rpcResult(await parseJsonRpc(getResponse))["status"]).toBe("failed");

        const resultResponse = await post(
            fullPath,
            legacyRequest("legacy-task-error-result", "tasks/result", { taskId }),
            baseLegacyHeaders,
        );
        expect(rpcResult(await parseJsonRpc(resultResponse))["isError"]).toBe(true);
    });

    test("an unknown-only tasks/update leaves the outstanding request intact", async () => {
        const taskId = await createModernTask("task_input_req", "unknown-update-create");
        const updateBody = modernRequest("unknown-update", "tasks/update", {
            taskId,
            inputResponses: { unknown: { action: "accept" } },
        }, modernMetaWithTasks());
        const updateResponse = await post(fullPath, updateBody, {
            ...baseModernHeaders,
            "Mcp-Method": "tasks/update",
            "Mcp-Name": taskId,
        });
        expect(updateResponse.status).toBe(200);
        expect(rpcResult(await parseJsonRpc(updateResponse))["resultType"]).toBe("complete");

        const task = await getModernTask(taskId, "unknown-update-get");
        expect(task["status"]).toBe("input_required");
        expect(task["inputRequests"]).toHaveProperty("confirm");
    });
});

describe("Spec regressions — MRTR caching and streaming boundary", () => {
    test("a completed resources/read retry is forced to ttlMs=0/private", async () => {
        const uri = "mcp2://test/mrtr-cache";
        const firstBody = modernRequest("resource-mrtr-first", "resources/read", { uri }, modernMetaWithElicitation());
        const firstResponse = await post(fullPath, firstBody, {
            ...baseModernHeaders,
            "Mcp-Method": "resources/read",
            "Mcp-Name": uri,
        });
        const firstResult = rpcResult(await parseJsonRpc(firstResponse));
        expect(firstResult["resultType"]).toBe("input_required");

        const retryBody = modernRequest("resource-mrtr-retry", "resources/read", {
            uri,
            requestState: firstResult["requestState"],
            inputResponses: {
                confirm: { action: "accept", content: { confirmed: true } },
            },
        }, modernMetaWithElicitation());
        const retryResponse = await post(fullPath, retryBody, {
            ...baseModernHeaders,
            "Mcp-Method": "resources/read",
            "Mcp-Name": uri,
        });
        const retryResult = rpcResult(await parseJsonRpc(retryResponse));
        expect(retryResult["resultType"]).toBe("complete");
        expect(retryResult["ttlMs"]).toBe(0);
        expect(retryResult["cacheScope"]).toBe("private");
    });

    test("subscriptions/listen is explicitly unsupported with a JSON -32601 response", async () => {
        const body = modernRequest("listen-unsupported", "subscriptions/listen", {
            notifications: {},
        });
        const response = await post(fullPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "subscriptions/listen",
        });
        expect(response.status).toBe(404);
        expect(response.headers.get("content-type")).toContain("application/json");
        expect(rpcError(await parseJsonRpc(response)).code).toBe(-32601);
    });

    test("ordinary synchronous requests use application/json", async () => {
        const response = await postModern(fullPath, modernRequest("json-only", "tools/list"));
        expect(response.status).toBe(200);
        expect(response.headers.get("content-type")).toContain("application/json");
    });
});
