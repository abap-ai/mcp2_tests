import { Client } from "@modelcontextprotocol/client";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { endpoints, getEndpointUrl } from "../config.js";

const MODERN_VERSION = "2026-07-28";

async function withModernClient<T>(
    serverPath: string,
    fn: (client: Client) => Promise<T>,
): Promise<T> {
    const client = new Client(
        { name: "mcp2-test-modern-tools", version: "1.0.0" },
        { versionNegotiation: { mode: { pin: MODERN_VERSION } } },
    );
    const transport = new StreamableHTTPClientTransport(getEndpointUrl(serverPath));
    await client.connect(transport);
    try {
        return await fn(client);
    } finally {
        await client.close();
    }
}

describe("Modern v2 SDK — tools", () => {
    test("tools/list returns echo, error_test, structured_output", async () => {
        await withModernClient(endpoints.full, async client => {
            const { tools } = await client.listTools();
            const names = tools.map(t => t.name);
            expect(names).toContain("echo");
            expect(names).toContain("error_test");
            expect(names).toContain("structured_output");
        });
    });

    test("echo tool inputSchema has message with x-mcp-header annotation", async () => {
        await withModernClient(endpoints.full, async client => {
            const { tools } = await client.listTools();
            const echo = tools.find(t => t.name === "echo");
            expect(echo?.inputSchema.properties).toMatchObject({
                message: expect.objectContaining({ "x-mcp-header": "Message" }),
            });
        });
    });

    test("echo tool advertises icons", async () => {
        await withModernClient(endpoints.full, async client => {
            const { tools } = await client.listTools();
            const echo = tools.find(t => t.name === "echo");
            expect(echo?.icons).toEqual([
                {
                    src: "https://example.com/mcp2/echo.png",
                    mimeType: "image/png",
                    sizes: ["32x32"],
                },
            ]);
        });
    });

    test("structured_output tool has outputSchema", async () => {
        await withModernClient(endpoints.full, async client => {
            const { tools } = await client.listTools();
            const so = tools.find(t => t.name === "structured_output");
            expect(so?.outputSchema).toBeDefined();
            expect(so?.outputSchema?.properties).toHaveProperty("value");
            expect(so?.outputSchema?.properties).toHaveProperty("label");
        });
    });

    test("calls echo tool — SDK auto-sends Mcp-Param-Message header", async () => {
        await withModernClient(endpoints.full, async client => {
            const result = await client.callTool({
                name: "echo",
                arguments: { message: "hello modern" },
            });
            expect(result.isError).toBeFalsy();
            expect(result.content).toEqual([{ type: "text", text: "hello modern" }]);
        });
    });

    test("error_test returns isError=true", async () => {
        await withModernClient(endpoints.full, async client => {
            const result = await client.callTool({ name: "error_test" });
            expect(result.isError).toBe(true);
        });
    });

    test("schema validation failures return isError=true", async () => {
        await withModernClient(endpoints.full, async client => {
            const result = await client.callTool({
                name: "echo",
                arguments: { message: 123 as unknown as string },
            });
            expect(result.isError).toBe(true);
            expect(result.content?.[0]).toMatchObject({
                type: "text",
                text: expect.stringContaining("Invalid tool input"),
            });
        });
    });

    test("structured_output returns structuredContent", async () => {
        await withModernClient(endpoints.full, async client => {
            const result = await client.callTool({ name: "structured_output" });
            expect(result.isError).toBeFalsy();
            expect(result.structuredContent).toMatchObject({ value: 42, label: "test" });
        });
    });

    test("content_blocks returns annotated text, resource_link and embedded resources", async () => {
        await withModernClient(endpoints.full, async client => {
            const result = await client.callTool({ name: "content_blocks" });
            expect(result.isError).toBeFalsy();
            const content = result.content as Array<Record<string, unknown>>;
            expect(content).toHaveLength(4);

            expect(content[0]).toEqual({
                type: "text",
                text: "annotated",
                annotations: {
                    audience: ["user", "assistant"],
                    priority: 0.5,
                    lastModified: "2026-07-01T08:00:00Z",
                },
            });

            expect(content[1]).toEqual({
                type: "resource_link",
                uri: "mcp2://test/text",
                name: "text-resource",
                title: "Text Resource",
                description: "Linked plain-text test resource",
                mimeType: "text/plain",
                size: 25,
            });

            expect(content[2]).toEqual({
                type: "resource",
                resource: {
                    uri: "mcp2://test/text",
                    text: "embedded text contents",
                    mimeType: "text/plain",
                },
            });

            expect(content[3]).toEqual({
                type: "resource",
                resource: {
                    uri: "mcp2://test/blob",
                    blob: "aGVsbG8gYmxvYg==",
                    mimeType: "application/octet-stream",
                },
                annotations: { audience: ["assistant"] },
            });
        });
    });

    test("unknown tool returns invalid params", async () => {
        await withModernClient(endpoints.full, async client => {
            await expect(
                client.callTool({ name: "no_such_tool" }),
            ).rejects.toMatchObject({ code: -32602 });
        });
    });
});
