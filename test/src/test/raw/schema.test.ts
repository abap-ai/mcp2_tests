import { endpoints } from "../config.js";
import {
    LEGACY_VERSIONS,
    baseLegacyHeaders,
    legacyRequest,
    modernRequest,
    modernMetaWithSampling,
    modernMetaWithTasks,
    post,
    postModern,
    parseJsonRpc,
    rpcResult,
} from "../helpers/rawHttp.js";
import {
    expectSchemaConformant,
    expectTasksExtensionConformant,
} from "../helpers/schemaConformance.js";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("Official pinned MCP schema conformance", () => {
    test("vendored schema checksums match the provenance manifest", () => {
        const pin = JSON.parse(readFileSync(resolve(process.cwd(), "schema/pin.json"), "utf8")) as {
            commit: string;
            files: Record<string, string>;
            extensions: Record<string, { commit: string; files: Record<string, string> }>;
        };
        expect(pin.commit).toMatch(/^[0-9a-f]{40}$/);
        const pinnedFiles = [
            ...Object.entries(pin.files),
            ...Object.values(pin.extensions).flatMap(extension => {
                expect(extension.commit).toMatch(/^[0-9a-f]{40}$/);
                return Object.entries(extension.files);
            }),
        ];
        for (const [file, expected] of pinnedFiles) {
            const actual = createHash("sha256")
                .update(readFileSync(resolve(process.cwd(), "schema", file)))
                .digest("hex");
            expect(actual).toBe(expected);
        }
    });

    test.each(LEGACY_VERSIONS)("%s initialize response conforms", async version => {
        const response = await post(endpoints.full, legacyRequest("schema-init", "initialize", {
            protocolVersion: version,
            capabilities: {},
            clientInfo: { name: "schema-test", version: "1.0.0" },
        }), { ...baseLegacyHeaders, "Mcp-Protocol-Version": version });
        const body = await response.json();
        expectSchemaConformant(body, version, version === "2025-11-25" ? "JSONRPCResultResponse" : "JSONRPCResponse");
        expectSchemaConformant(body.result, version, "InitializeResult");
    });

    test.each([
        ["server/discover", {}, "DiscoverResult"],
        ["tools/list", {}, "ListToolsResult"],
        ["resources/list", {}, "ListResourcesResult"],
        ["resources/templates/list", {}, "ListResourceTemplatesResult"],
        ["prompts/list", {}, "ListPromptsResult"],
    ] as const)("modern %s result conforms", async (method, params, definition) => {
        const response = await postModern(endpoints.full, modernRequest(`schema-${method}`, method, params));
        const body = await response.json() as { result: unknown };
        expectSchemaConformant(body, "draft", "JSONRPCResultResponse");
        expectSchemaConformant(body.result, "draft", definition);
    });

    test("modern tool result and structured content conform", async () => {
        const response = await postModern(endpoints.full, modernRequest("schema-tool", "tools/call", {
            name: "structured_output",
            arguments: {},
        }), { "Mcp-Param-Message": "" });
        const body = await response.json() as { result: unknown };
        expectSchemaConformant(body.result, "draft", "CallToolResult");
    });

    test.each([
        ["resources/read", { uri: "mcp2://test/text" }, "ReadResourceResult"],
        ["prompts/get", { name: "simple" }, "GetPromptResult"],
        ["completion/complete", {
            ref: { type: "ref/prompt", name: "with_args" },
            argument: { name: "topic", value: "" },
        }, "CompleteResult"],
    ] as const)("modern %s completed result conforms", async (method, params, definition) => {
        const response = await postModern(endpoints.full, modernRequest(`schema-complete-${method}`, method, params));
        const result = rpcResult(await parseJsonRpc(response));
        expectSchemaConformant(result, "draft", definition);
    });

    test("modern MRTR input-required result conforms", async () => {
        const body = modernRequest("schema-input-required", "tools/call", {
            name: "mrtr_test",
            arguments: {},
        }, modernMetaWithSampling());
        const response = await postModern(endpoints.full, body);
        const result = rpcResult(await parseJsonRpc(response));
        expectSchemaConformant(result, "draft", "InputRequiredResult");
    });

    test("modern Tasks create/get results conform to the pinned extension schema", async () => {
        const createBody = modernRequest("schema-task-create", "tools/call", {
            name: "task_working",
        }, modernMetaWithTasks());
        const createResponse = await postModern(endpoints.full, createBody);
        const createResult = rpcResult(await parseJsonRpc(createResponse));
        expect(createResult["resultType"]).toBe("task");
        expectTasksExtensionConformant(createResult, "CreateTaskResult");

        const taskId = createResult["taskId"] as string;
        const getBody = modernRequest("schema-task-get", "tasks/get", { taskId }, modernMetaWithTasks());
        const getResponse = await postModern(endpoints.full, getBody);
        const getResult = rpcResult(await parseJsonRpc(getResponse));
        expect(getResult["resultType"]).toBe("complete");
        expectTasksExtensionConformant(getResult, "GetTaskResult");
    });

    test.each(LEGACY_VERSIONS)("%s method results follow the latest legacy schema profile", async version => {
        const headers = { ...baseLegacyHeaders, "Mcp-Protocol-Version": version };
        const response = await post(endpoints.full, legacyRequest(`schema-legacy-tool-${version}`, "tools/call", {
            name: "content_blocks",
        }), headers);
        const result = rpcResult(await parseJsonRpc(response));
        expectSchemaConformant(result, "2025-11-25", "CallToolResult");
    });

    test("modern protocol error conforms", async () => {
        const response = await postModern(endpoints.full, modernRequest("schema-error", "does/not-exist"));
        const body = await response.json();
        expectSchemaConformant(body, "draft", "JSONRPCErrorResponse");
    });
});
