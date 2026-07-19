/**
 * Legacy-era tasks extension through the v2 SDK.
 *
 * The 2025-11-25 wire registry has no runtime for tasks/* methods; the SDK's
 * documented interop path is client.request() with the official zod result
 * schemas. That is exactly what makes this file valuable next to the raw
 * tests in raw/http.test.ts: every response here is validated against the
 * spec schemas the reference SDK ships, so a drift in our legacy task wire
 * shape (field names, nesting, required fields) fails loudly.
 */
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import {
    CallToolResultSchema,
    CancelTaskResultSchema,
    CreateTaskResultSchema,
    GetTaskResultSchema,
    ListTasksResultSchema,
} from "@modelcontextprotocol/core";
import { Client as ClientV1 } from "mcp-sdk-v1/client/index.js";
import { StreamableHTTPClientTransport as StreamableHTTPClientTransportV1 } from "mcp-sdk-v1/client/streamableHttp.js";
import { endpoints, getEndpointUrl } from "../config.js";

async function withLegacyClient<T>(fn: (client: Client) => Promise<T>): Promise<T> {
    const client = new Client(
        { name: "mcp2-test-legacy-tasks", version: "1.0.0" },
        { versionNegotiation: { mode: "legacy" } },
    );
    const transport = new StreamableHTTPClientTransport(getEndpointUrl(endpoints.full));
    await client.connect(transport);
    try {
        return await fn(client);
    } finally {
        await client.close();
    }
}

async function createTask(client: Client, toolName: string) {
    // 2025-11-25 requires the per-request task opt-in (params.task); the SDK
    // rejects task results for non-augmented legacy requests with -32600.
    return client.request(
        { method: "tools/call", params: { name: toolName, task: {} } },
        CreateTaskResultSchema,
    );
}

describe("Legacy era — tasks via v2 SDK with official schemas", () => {
    test("tools/call task_working parses as CreateTaskResult", async () => {
        await withLegacyClient(async client => {
            const result = await createTask(client, "task_working");
            expect(result.task.taskId.length).toBeGreaterThan(0);
            expect(result.task.status).toBe("working");
            expect(result.task.pollInterval).toBe(500);
        });
    });

    test("tasks/get parses as GetTaskResult (root-level task fields)", async () => {
        await withLegacyClient(async client => {
            const created = await createTask(client, "task_working");
            const result = await client.request(
                { method: "tasks/get", params: { taskId: created.task.taskId } },
                GetTaskResultSchema,
            );
            expect(result.taskId).toBe(created.task.taskId);
            expect(result.status).toBe("working");
            expect(result.createdAt).toBeTruthy();
        });
    });

    test("tasks/list parses as ListTasksResult and contains the created task", async () => {
        await withLegacyClient(async client => {
            const created = await createTask(client, "task_working");
            const result = await client.request(
                { method: "tasks/list", params: {} },
                ListTasksResultSchema,
            );
            const ids = result.tasks.map(t => t.taskId);
            expect(ids).toContain(created.task.taskId);
        });
    });

    test("tasks/cancel parses as CancelTaskResult with status cancelled", async () => {
        await withLegacyClient(async client => {
            const created = await createTask(client, "task_working");
            const result = await client.request(
                { method: "tasks/cancel", params: { taskId: created.task.taskId } },
                CancelTaskResultSchema,
            );
            expect(result.taskId).toBe(created.task.taskId);
            expect(result.status).toBe("cancelled");
        });
    });

    test("tasks/result on a completed task parses as a CallToolResult with related-task _meta", async () => {
        await withLegacyClient(async client => {
            const created = await createTask(client, "task_completed");
            const result = await client.request(
                { method: "tasks/result", params: { taskId: created.task.taskId } },
                CallToolResultSchema,
            );
            const text = result.content[0] as { type: string; text: string };
            expect(text.text).toContain("task completed");
            const meta = result._meta as Record<string, { taskId?: string }>;
            expect(meta["io.modelcontextprotocol/related-task"]?.taskId).toBe(created.task.taskId);
        });
    });
});

/**
 * The same flows through the OLD v1 SDK (@modelcontextprotocol/sdk 1.x), i.e.
 * a real 2025-era client: standard initialize + callTool. This is the client
 * population the legacy era exists for.
 */
describe("Legacy era — v1 SDK client compatibility", () => {
    async function withV1Client<T>(fn: (client: ClientV1) => Promise<T>): Promise<T> {
        const client = new ClientV1({ name: "mcp2-test-v1-tasks", version: "1.0.0" });
        const transport = new StreamableHTTPClientTransportV1(getEndpointUrl(endpoints.full));
        await client.connect(transport);
        try {
            return await fn(client);
        } finally {
            await client.close();
        }
    }

    test("initialize surfaces the 2025-11-25 tasks capability shape", async () => {
        await withV1Client(async client => {
            const caps = client.getServerCapabilities() as Record<string, unknown>;
            const tasks = caps["tasks"] as Record<string, unknown>;
            expect(tasks).toBeDefined();
            expect(tasks["list"]).toEqual({});
            expect(tasks["cancel"]).toEqual({});
            expect(tasks["requests"]).toEqual({ tools: { call: {} } });
            // the draft's extensions key must not leak into the legacy era
            expect(caps["extensions"]).toBeUndefined();
        });
    });

    test("plain callTool on the gated tool gets a synchronous CallToolResult", async () => {
        // A v1 client that never opts in via params.task must receive a
        // parseable CallToolResult, not an unsolicited {task: ...} shape.
        await withV1Client(async client => {
            const result = await client.callTool({ name: "task_gated", arguments: {} });
            const content = result.content as Array<{ type: string; text: string }>;
            expect(content[0].text).toContain("synchronously");
        });
    });
});
