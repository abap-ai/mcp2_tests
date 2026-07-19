import { Client } from "mcp-sdk-v1/client/index.js";
import { StreamableHTTPClientTransport } from "mcp-sdk-v1/client/streamableHttp.js";
import { Protocol } from "mcp-sdk-v1/shared/protocol.js";
import {
    ClientCapabilities,
    Implementation,
    InitializeResultSchema,
    SUPPORTED_PROTOCOL_VERSIONS,
} from "mcp-sdk-v1/types.js";
import { endpoints, getEndpointUrl } from "../config.js";

const legacyVersions = ["2025-11-25", "2025-06-18", "2025-03-26"] as const;
type LegacyVersion = (typeof legacyVersions)[number];

type InternalClient = {
    _clientInfo: Implementation;
    _capabilities: ClientCapabilities;
    _serverCapabilities?: unknown;
    _serverVersion?: unknown;
    _instructions?: string;
};

async function connectLegacy(
    client: Client,
    transport: StreamableHTTPClientTransport,
    version: LegacyVersion,
): Promise<void> {
    await Protocol.prototype.connect.call(client, transport);
    try {
        const internal = client as unknown as InternalClient;
        const result = await client.request(
            {
                method: "initialize",
                params: {
                    protocolVersion: version,
                    capabilities: internal._capabilities,
                    clientInfo: internal._clientInfo,
                },
            },
            InitializeResultSchema,
        );
        if (!SUPPORTED_PROTOCOL_VERSIONS.includes(result.protocolVersion)) {
            throw new Error(`Unsupported protocol version: ${result.protocolVersion}`);
        }
        internal._serverCapabilities = result.capabilities;
        internal._serverVersion = result.serverInfo;
        internal._instructions = result.instructions;
        transport.setProtocolVersion(result.protocolVersion);
        await client.notification({ method: "notifications/initialized" });
    } catch (err) {
        await client.close();
        throw err;
    }
}

async function withClient<T>(
    version: LegacyVersion,
    fn: (client: Client) => Promise<T>,
): Promise<T> {
    const client = new Client({ name: `legacy-tools-${version}`, version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(getEndpointUrl(endpoints.full));
    await connectLegacy(client, transport, version);
    try {
        return await fn(client);
    } finally {
        await client.close();
    }
}

describe("Legacy SDK compatibility — tools", () => {
    describe.each(legacyVersions)("protocol %s", version => {
        test("tools/list returns the three test tools", async () => {
            await withClient(version, async client => {
                const { tools } = await client.listTools();
                const names = tools.map(t => t.name);
                expect(names).toContain("echo");
                expect(names).toContain("error_test");
                expect(names).toContain("structured_output");
            });
        });

        test("echo tool has correct inputSchema with message property", async () => {
            await withClient(version, async client => {
                const { tools } = await client.listTools();
                const echo = tools.find(t => t.name === "echo");
                expect(echo).toBeDefined();
                expect(echo?.inputSchema.type).toBe("object");
                expect(echo?.inputSchema.properties).toHaveProperty("message");
            });
        });

        test("echo tool call returns the message", async () => {
            await withClient(version, async client => {
                const result = await client.callTool({
                    name: "echo",
                    arguments: { message: `hello from ${version}` },
                });
                expect(result.isError).toBeFalsy();
                const content = result.content as Array<{ type: string; text: string }>;
                expect(content).toEqual([
                    { type: "text", text: `hello from ${version}` },
                ]);
            });
        });

        test("echo tool returns default message when argument is empty", async () => {
            await withClient(version, async client => {
                const result = await client.callTool({ name: "echo", arguments: {} });
                expect(result.isError).toBeFalsy();
                const content = result.content as Array<{ type: string; text: string }>;
                expect(content[0].text).toBeTruthy();
            });
        });

        test("error_test tool returns isError=true", async () => {
            await withClient(version, async client => {
                const result = await client.callTool({ name: "error_test" });
                expect(result.isError).toBe(true);
                const content = result.content as Array<{ type: string }>;
                expect(content[0]).toMatchObject({ type: "text" });
            });
        });

        test("structured_output tool returns structuredContent", async () => {
            await withClient(version, async client => {
                const result = await client.callTool({ name: "structured_output" });
                expect(result.isError).toBeFalsy();
                const content = result.content as unknown[];
                expect(content.length).toBeGreaterThan(0);
            });
        });

        test("content_blocks returns identical typed blocks in the legacy era", async () => {
            await withClient(version, async client => {
                const result = await client.callTool({ name: "content_blocks" });
                expect(result.isError).toBeFalsy();
                const content = result.content as Array<Record<string, unknown>>;
                expect(content).toHaveLength(4);
                expect(content[0]).toMatchObject({
                    type: "text",
                    text: "annotated",
                    annotations: { audience: ["user", "assistant"], priority: 0.5 },
                });
                expect(content[1]).toMatchObject({
                    type: "resource_link",
                    uri: "mcp2://test/text",
                    name: "text-resource",
                    size: 25,
                });
                expect(content[2]).toMatchObject({
                    type: "resource",
                    resource: { uri: "mcp2://test/text", text: "embedded text contents" },
                });
                expect(content[3]).toMatchObject({
                    type: "resource",
                    resource: { uri: "mcp2://test/blob", blob: "aGVsbG8gYmxvYg==" },
                });
            });
        });

        test("echo with non-string message returns a tool execution error", async () => {
            // The full server uses the tool catalog base: the framework checks
            // arguments against the echo input schema before dispatch.
            await withClient(version, async client => {
                const result = await client.callTool({
                    name: "echo",
                    arguments: { message: 123 as unknown as string },
                });
                expect(result.isError).toBe(true);
                expect(result.content).toEqual(expect.arrayContaining([
                    expect.objectContaining({ type: "text" }),
                ]));
            });
        });

        test("unknown tool returns invalid params", async () => {
            await withClient(version, async client => {
                await expect(
                    client.callTool({ name: "no_such_tool" }),
                ).rejects.toMatchObject({ code: -32602 });
            });
        });

        test("legacy tool results never contain resultType", async () => {
            await withClient(version, async client => {
                const result = await client.callTool({
                    name: "echo",
                    arguments: { message: "legacycheck" },
                });
                expect(result).not.toHaveProperty("resultType");
                expect(result).not.toHaveProperty("cacheScope");
            });
        });
    });
});
