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
    const client = new Client({ name: `legacy-resources-${version}`, version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(getEndpointUrl(endpoints.full));
    await connectLegacy(client, transport, version);
    try {
        return await fn(client);
    } finally {
        await client.close();
    }
}

describe("Legacy SDK compatibility — resources", () => {
    describe.each(legacyVersions)("protocol %s", version => {
        test("resources/list returns text and json resources", async () => {
            await withClient(version, async client => {
                const { resources } = await client.listResources();
                const uris = resources.map(r => r.uri);
                expect(uris).toContain("mcp2://test/text");
                expect(uris).toContain("mcp2://test/json");
            });
        });

        test("resource list items have required fields", async () => {
            await withClient(version, async client => {
                const { resources } = await client.listResources();
                for (const r of resources) {
                    expect(r.uri).toBeTruthy();
                    expect(r.name).toBeTruthy();
                    expect(r.mimeType).toBeTruthy();
                }
            });
        });

        test("reads the text resource", async () => {
            await withClient(version, async client => {
                const { contents } = await client.readResource({ uri: "mcp2://test/text" });
                expect(contents).toHaveLength(1);
                expect(contents[0]).toMatchObject({
                    uri: "mcp2://test/text",
                    mimeType: "text/plain",
                    text: "Hello from MCP2 test server.",
                });
            });
        });

        test("reads the json resource", async () => {
            await withClient(version, async client => {
                const { contents } = await client.readResource({ uri: "mcp2://test/json" });
                expect(contents).toHaveLength(1);
                expect(contents[0]).toMatchObject({
                    uri: "mcp2://test/json",
                    mimeType: "application/json",
                });
                expect((contents[0] as { text: string }).text).toContain('"key"');
            });
        });

        test("unknown resource URI returns the latest legacy resource-not-found code", async () => {
            await withClient(version, async client => {
                await expect(
                    client.readResource({ uri: "mcp2://other/does-not-exist" }),
                ).rejects.toMatchObject({ code: -32002 });
            });
        });

        test("resources/templates/list returns the test template", async () => {
            await withClient(version, async client => {
                const { resourceTemplates } = await client.listResourceTemplates();
                const tmpl = resourceTemplates.find(t => t.uriTemplate === "mcp2://test/{name}");
                expect(tmpl).toBeDefined();
                expect(tmpl?.name).toBe("test-by-name");
            });
        });

        test("template has required fields", async () => {
            await withClient(version, async client => {
                const { resourceTemplates } = await client.listResourceTemplates();
                for (const t of resourceTemplates) {
                    expect(t.uriTemplate).toBeTruthy();
                    expect(t.name).toBeTruthy();
                    expect(t.mimeType).toBeTruthy();
                }
            });
        });
    });
});
