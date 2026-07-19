import { Client } from "@modelcontextprotocol/client";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { endpoints, getEndpointUrl } from "../config.js";
import {
    post, parseJsonRpc, rpcResult,
    modernRequest, modernMetaWithTasks,
    baseModernHeaders,
} from "../helpers/rawHttp.js";

const MODERN_VERSION = "2026-07-28";

type ElicitResult = {
    action: "accept" | "decline" | "cancel";
    content?: Record<string, string | number | boolean | string[]>;
};

async function withElicitClient<T>(
    fn: (client: Client) => Promise<T>,
    elicitHandler: (params: unknown) => Promise<ElicitResult>,
): Promise<T> {
    const client = new Client(
        { name: "mcp2-test-elicitation", version: "1.0.0" },
        {
            capabilities: { elicitation: {} },
            versionNegotiation: { mode: { pin: MODERN_VERSION } },
        },
    );
    // Typed registration (no casts): the SDK also validates the incoming
    // elicitation/create request and our result against the era's wire
    // schemas, so a malformed server payload fails here, not silently.
    client.setRequestHandler("elicitation/create", async request => elicitHandler(request.params));
    const transport = new StreamableHTTPClientTransport(getEndpointUrl(endpoints.demoWf));
    await client.connect(transport);
    try {
        return await fn(client);
    } finally {
        await client.close();
    }
}

describe("Modern v2 SDK — elicitation (MRTR)", () => {
    test("approval_required with accept handler returns approved text", async () => {
        await withElicitClient(
            async client => {
                const result = await client.callTool({
                    name: "approval_required",
                    arguments: { request_summary: "integration test" },
                });
                expect(result.isError).toBeFalsy();
                const text = (result.content[0] as { text: string }).text;
                expect(text).toContain("Approved");
                // The summary survives the round-trip via requestState...
                expect(text).toContain("integration test");
                // ...and the elicited reason comes back from the form.
                expect(text).toContain("finance signed off");
            },
            async () => ({
                action: "accept" as const,
                content: { approval_reason: "finance signed off" },
            }),
        );
    });

    test("approval elicitation carries the typed flat requestedSchema", async () => {
        // The demo builds its form schema with zcl_mcp2_elicit_schema — assert
        // the exact wire shape the client-side handler receives.
        let captured: Record<string, unknown> | undefined;
        await withElicitClient(
            async client => {
                await client.callTool({
                    name: "approval_required",
                    arguments: { request_summary: "schema capture" },
                });
                expect(captured).toBeDefined();
                const params = captured as Record<string, unknown>;
                expect(params["mode"]).toBe("form");
                const schema = params["requestedSchema"] as Record<string, unknown>;
                expect(schema["type"]).toBe("object");
                const props = schema["properties"] as Record<string, Record<string, unknown>>;
                // The elicited field is deliberately NOT named like the tool's
                // own request_summary argument — they are different questions.
                expect(props["approval_reason"]).toEqual({
                    type: "string",
                    title: "Approval reason",
                    description: "Why should this request be approved?",
                });
                expect(schema["required"]).toEqual(["approval_reason"]);
                // The tool input schema must not leak in: no x-mcp-header anywhere.
                expect(JSON.stringify(schema)).not.toContain("x-mcp-header");
                expect(props["request_summary"]).toBeUndefined();
            },
            async params => {
                captured = params as Record<string, unknown>;
                return { action: "accept" as const, content: { approval_reason: "schema capture" } };
            },
        );
    });

    test("approval_required with decline handler returns declined text", async () => {
        await withElicitClient(
            async client => {
                const result = await client.callTool({
                    name: "approval_required",
                    arguments: { request_summary: "decline test" },
                });
                expect(result.isError).toBeFalsy();
                const text = (result.content[0] as { text: string }).text;
                expect(text).toMatch(/decline/i);
            },
            async () => ({ action: "decline" as const }),
        );
    });

    test("approval_required with cancel handler returns declined text", async () => {
        await withElicitClient(
            async client => {
                const result = await client.callTool({
                    name: "approval_required",
                    arguments: { request_summary: "cancel test" },
                });
                expect(result.isError).toBeFalsy();
                const text = (result.content[0] as { text: string }).text;
                expect(text).toMatch(/cancel/i);
            },
            async () => ({ action: "cancel" as const }),
        );
    });

    test("approval_required without the required request_summary is an isError result", async () => {
        // request_summary is advertised as required, so an omitted argument is
        // a tool-level validation failure — not a JSON-RPC error.
        await withElicitClient(
            async client => {
                const result = await client.callTool({
                    name: "approval_required",
                    arguments: {},
                });
                expect(result.isError).toBe(true);
            },
            async () => ({ action: "accept" as const, content: { approval_reason: "unused" } }),
        );
    });

    test("without elicitation capability server returns fallback text", async () => {
        const client = new Client(
            { name: "mcp2-test-no-elicitation", version: "1.0.0" },
            { versionNegotiation: { mode: { pin: MODERN_VERSION } } },
        );
        const transport = new StreamableHTTPClientTransport(getEndpointUrl(endpoints.demoWf));
        await client.connect(transport);
        try {
            const result = await client.callTool({
                name: "approval_required",
                arguments: { request_summary: "no-cap test" },
            });
            expect(result.isError).toBeFalsy();
            const text = (result.content[0] as { text: string }).text;
            expect(text).toContain("did not declare form elicitation");
        } finally {
            await client.close();
        }
    });

    test("tasks/update to resume persisted input_required task", async () => {
        const fullPath = endpoints.full;

        // Create a task stuck in input_required state via the task_input_req tool.
        const callBody = modernRequest("tue1", "tools/call", { name: "task_input_req" }, modernMetaWithTasks());
        const callResp = await post(fullPath, callBody, {
            ...baseModernHeaders,
            "Mcp-Method": "tools/call",
            "Mcp-Name": "task_input_req",
        });
        expect(callResp.status).toBe(200);
        // Modern task shapes are flat: taskId lives at the result root.
        const taskId = rpcResult(await parseJsonRpc(callResp))["taskId"] as string;

        // Confirm the task is in input_required state before updating.
        const getBody = modernRequest("tue2", "tasks/get", { taskId }, modernMetaWithTasks());
        const getResp = await post(fullPath, getBody, {
            ...baseModernHeaders, "Mcp-Method": "tasks/get", "Mcp-Name": taskId,
        });
        const getResult = rpcResult(await parseJsonRpc(getResp));
        expect(getResult["status"]).toBe("input_required");
        const requests = getResult["inputRequests"] as Record<string, Record<string, unknown>>;
        expect(requests["confirm"]["method"]).toBe("elicitation/create");

        // Resume the task via tasks/update with client input responses.
        const updateBody = modernRequest("tue3", "tasks/update", {
            taskId,
            inputResponses: { confirm: { action: "accept" } },
        }, modernMetaWithTasks());
        const updateResp = await post(fullPath, updateBody, {
            ...baseModernHeaders,
            "Mcp-Method": "tasks/update",
            "Mcp-Name": taskId,
        });
        expect(updateResp.status).toBe(200);
        const updateResult = rpcResult(await parseJsonRpc(updateResp));
        expect(updateResult["resultType"]).toBe("complete");
        expect(updateResult["task"]).toBeUndefined();

        const finalResp = await post(fullPath, getBody, {
            ...baseModernHeaders, "Mcp-Method": "tasks/get", "Mcp-Name": taskId,
        });
        const finalResult = rpcResult(await parseJsonRpc(finalResp));
        expect(finalResult["status"]).toBe("completed");
    });
});
