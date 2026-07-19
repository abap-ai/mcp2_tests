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
    const client = new Client({ name: `legacy-completions-${version}`, version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(getEndpointUrl(endpoints.full));
    await connectLegacy(client, transport, version);
    try {
        return await fn(client);
    } finally {
        await client.close();
    }
}

describe("Legacy SDK compatibility — completions", () => {
    describe.each(legacyVersions)("protocol %s", version => {
        test("completes prompt arg with empty prefix returns all values", async () => {
            await withClient(version, async client => {
                const result = await client.complete({
                    ref: { type: "ref/prompt", name: "with_args" },
                    argument: { name: "topic", value: "" },
                });
                expect(result.completion.values).toContain("ABAP");
                expect(result.completion.values).toContain("MCP");
                expect(result.completion.values).toContain("AI");
                expect(result.completion.total).toBe(3);
                expect(result.completion.hasMore).toBe(false);
            });
        });

        test("completes prompt arg with prefix filters results", async () => {
            await withClient(version, async client => {
                const result = await client.complete({
                    ref: { type: "ref/prompt", name: "with_args" },
                    argument: { name: "topic", value: "AB" },
                });
                expect(result.completion.values).toContain("ABAP");
                expect(result.completion.values).not.toContain("MCP");
                expect(result.completion.values).not.toContain("AI");
            });
        });

        test("completes resource template name argument", async () => {
            await withClient(version, async client => {
                const result = await client.complete({
                    ref: { type: "ref/resource", uri: "mcp2://test/{name}" },
                    argument: { name: "name", value: "" },
                });
                expect(result.completion.values).toContain("text");
                expect(result.completion.values).toContain("json");
            });
        });

        test("completes resource template name with prefix", async () => {
            await withClient(version, async client => {
                const result = await client.complete({
                    ref: { type: "ref/resource", uri: "mcp2://test/{name}" },
                    argument: { name: "name", value: "j" },
                });
                expect(result.completion.values).toContain("json");
                expect(result.completion.values).not.toContain("text");
            });
        });

        test("completion result has required shape", async () => {
            await withClient(version, async client => {
                const result = await client.complete({
                    ref: { type: "ref/prompt", name: "with_args" },
                    argument: { name: "topic", value: "M" },
                });
                expect(typeof result.completion.total).toBe("number");
                expect(typeof result.completion.hasMore).toBe("boolean");
                expect(Array.isArray(result.completion.values)).toBe(true);
                for (const v of result.completion.values) {
                    expect(typeof v).toBe("string");
                }
            });
        });
    });
});
