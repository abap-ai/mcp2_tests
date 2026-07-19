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
};

async function withSchemaClient<T>(
    version: LegacyVersion,
    fn: (client: Client) => Promise<T>,
): Promise<T> {
    const client = new Client({ name: `legacy-schemas-${version}`, version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(getEndpointUrl(endpoints.schemas));
    await Protocol.prototype.connect.call(client, transport);
    try {
        const internal = client as unknown as InternalClient;
        const initialized = await client.request(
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
        if (!SUPPORTED_PROTOCOL_VERSIONS.includes(initialized.protocolVersion)) {
            throw new Error(`Unsupported protocol version: ${initialized.protocolVersion}`);
        }
        internal._serverCapabilities = initialized.capabilities;
        internal._serverVersion = initialized.serverInfo;
        transport.setProtocolVersion(initialized.protocolVersion);
        await client.notification({ method: "notifications/initialized" });
        return await fn(client);
    } finally {
        await client.close();
    }
}

describe("Legacy SDK compatibility — schema integration", () => {
    describe.each(legacyVersions)("protocol %s", version => {
        test("advertises complex and DDIC-derived schemas", async () => {
            await withSchemaClient(version, async client => {
                const { tools } = await client.listTools();
                const complex = tools.find(tool => tool.name === "schema_complex");
                const ddic = tools.find(tool => tool.name === "schema_ddic");
                expect(complex?.inputSchema).toMatchObject({
                    type: "object",
                    additionalProperties: false,
                });
                expect(ddic?.inputSchema.properties).toHaveProperty("handler_class");
            });
        });

        test("invalid complex input returns an actionable tool execution error", async () => {
            await withSchemaClient(version, async client => {
                const result = await client.callTool({
                    name: "schema_complex",
                    arguments: { code: "bad", quantity: 0, metadata: {} },
                });
                expect(result.isError).toBe(true);
                const content = result.content as Array<{ type: string; text?: string }>;
                expect(content[0]).toMatchObject({ type: "text" });
                expect(content[0]?.text).toContain("Invalid tool input");
                expect(content[0]?.text).toContain("/code");
                expect(content[0]?.text).toContain("/metadata/owner");
                expect(content[0]?.text).toContain("/quantity");
            });
        });
    });
});
