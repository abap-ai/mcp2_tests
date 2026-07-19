// Tasks extension tests intentionally use raw HTTP. TypeScript SDK beta.3's
// 2026-07-28 wire registry does not register tasks/get, tasks/update, or
// tasks/cancel, while its exported task schemas describe the deprecated
// 2025-11-25 vocabulary. Using it here would either fail locally or validate
// the wrong nested task shape instead of SEP-2663's flat result.
//
// Modern task shapes are flat (SEP-2663): CreateTaskResult = Result & Task and
// GetTaskResult = Result & DetailedTask, i.e. taskId / status / createdAt /
// lastUpdatedAt / ttlMs / result / error / inputRequests all at the result root.
import {
    post, parseJsonRpc, rpcResult, rpcError,
    modernRequest, modernMetaWithTasks,
    baseModernHeaders,
} from "../helpers/rawHttp.js";
import { endpoints } from "../config.js";

const fullPath = endpoints.full;

async function callTaskTool(toolName: string): Promise<Record<string, unknown>> {
    const body = modernRequest(`tk-${toolName}`, "tools/call", { name: toolName }, modernMetaWithTasks());
    const resp = await post(fullPath, body, {
        ...baseModernHeaders,
        "Mcp-Method": "tools/call",
        "Mcp-Name": toolName,
    });
    expect(resp.status).toBe(200);
    const result = rpcResult(await parseJsonRpc(resp));
    expect(result["resultType"]).toBe("task");
    return result;
}

async function tasksGet(taskId: string): Promise<Record<string, unknown>> {
    const body = modernRequest("tg-sdk", "tasks/get", { taskId }, modernMetaWithTasks());
    const resp = await post(fullPath, body, {
        ...baseModernHeaders,
        "Mcp-Method": "tasks/get",
        "Mcp-Name": taskId,
    });
    expect(resp.status).toBe(200);
    return rpcResult(await parseJsonRpc(resp));
}

describe("Modern wire — tasks extension", () => {
    test("tools/call with task capability returns a flat resultType=task", async () => {
        const task = await callTaskTool("task_completed");
        expect(task["taskId"]).toBeTruthy();
        expect(task["status"]).toBe("working");
        // Task shape requires createdAt / lastUpdatedAt and ttlMs (number | null).
        expect(typeof task["createdAt"]).toBe("string");
        expect(typeof task["lastUpdatedAt"]).toBe("string");
        expect("ttlMs" in task).toBe(true);
    });

    test("tasks/get returns flat task status and embedded result when complete", async () => {
        const task = await callTaskTool("task_completed");
        const result = await tasksGet(task["taskId"] as string);
        expect(result["status"]).toBe("completed");
        const payload = result["result"] as Record<string, Array<Record<string, string>>>;
        expect(payload["content"][0]["text"]).toBe("task completed successfully");
    });

    test("tasks/cancel transitions task to cancelled state", async () => {
        const task = await callTaskTool("task_working");
        const taskId = task["taskId"] as string;
        const body = modernRequest("tc-sdk", "tasks/cancel", { taskId }, modernMetaWithTasks());
        const resp = await post(fullPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tasks/cancel",
            "Mcp-Name": taskId,
        });
        expect(resp.status).toBe(200);
        const result = rpcResult(await parseJsonRpc(resp));
        expect(result["resultType"]).toBe("complete");
        expect(result["task"]).toBeUndefined();

        const getResult = await tasksGet(taskId);
        expect(getResult["status"]).toBe("cancelled");
    });

    test("tasks/cancel acks a task already in a terminal state (cooperative)", async () => {
        // The work finished before the cancel arrives: modern cancel must ack
        // with an empty complete result, not error.
        const task = await callTaskTool("task_completed");
        const taskId = task["taskId"] as string;
        // Ensure it has reached a terminal state.
        expect((await tasksGet(taskId))["status"]).toBe("completed");

        const body = modernRequest("tc-term", "tasks/cancel", { taskId }, modernMetaWithTasks());
        const resp = await post(fullPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tasks/cancel",
            "Mcp-Name": taskId,
        });
        expect(resp.status).toBe(200);
        const parsed = await parseJsonRpc(resp);
        expect(parsed["error"]).toBeUndefined();
        expect(rpcResult(parsed)["resultType"]).toBe("complete");
    });

    test("tasks/get with a mismatched Mcp-Name is rejected with -32020", async () => {
        const task = await callTaskTool("task_completed");
        const taskId = task["taskId"] as string;
        const body = modernRequest("tg-badname", "tasks/get", { taskId }, modernMetaWithTasks());
        const resp = await post(fullPath, body, {
            ...baseModernHeaders,
            "Mcp-Method": "tasks/get",
            "Mcp-Name": "not-the-task-id",
        });
        expect(resp.status).toBe(400);
        expect(rpcError(await parseJsonRpc(resp)).code).toBe(-32020);
    });

    test("task result payload is accessible after completion", async () => {
        const task = await callTaskTool("task_completed");
        const result = await tasksGet(task["taskId"] as string);
        const payload = result["result"] as Record<string, Array<Record<string, string>>>;
        expect(Array.isArray(payload["content"])).toBe(true);
        expect(payload["content"][0]["type"]).toBe("text");
        expect(payload["content"][0]["text"]).toBe("task completed successfully");
    });

    test("tasks/update resumes a persisted input_required task", async () => {
        const task = await callTaskTool("task_input_req");
        const taskId = task["taskId"] as string;

        const getResult = await tasksGet(taskId);
        expect(getResult["status"]).toBe("input_required");
        const requests = getResult["inputRequests"] as Record<string, Record<string, unknown>>;
        expect(requests["confirm"]["method"]).toBe("elicitation/create");

        const updateBody = modernRequest("tu-sdk", "tasks/update", {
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

        const finalResult = await tasksGet(taskId);
        expect(finalResult["status"]).toBe("completed");
    });
});
