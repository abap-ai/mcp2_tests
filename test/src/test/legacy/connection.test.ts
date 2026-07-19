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

async function makeClient(
    version: LegacyVersion,
    serverPath: string,
): Promise<{ client: Client; transport: StreamableHTTPClientTransport }> {
    const client = new Client({ name: `legacy-test-${version}`, version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(getEndpointUrl(serverPath));
    await connectLegacy(client, transport, version);
    return { client, transport };
}

async function withClient<T>(
    version: LegacyVersion,
    serverPath: string,
    fn: (client: Client) => Promise<T>,
): Promise<T> {
    const { client } = await makeClient(version, serverPath);
    try {
        return await fn(client);
    } finally {
        await client.close();
    }
}

describe("Legacy SDK compatibility — connection", () => {
    describe.each(legacyVersions)("protocol %s", version => {
        let client: Client;
        let transport: StreamableHTTPClientTransport;

        beforeEach(async () => {
            ({ client, transport } = await makeClient(version, endpoints.minimal));
        });

        afterEach(async () => {
            await client?.close();
        });

        test("initializes without a stateful session", () => {
            expect(transport.protocolVersion).toBe(version);
            expect(transport.sessionId).toBeUndefined();
        });

        test("serverInfo has name and version", () => {
            const info = client.getServerVersion();
            expect(info?.name).toBe("mcp2-test-minimal");
            expect(info?.version).toBe("1.0.0");
        });

        test("capabilities are an empty object (no tools/resources/prompts)", () => {
            const caps = client.getServerCapabilities();
            expect(caps).not.toHaveProperty("tools");
            expect(caps).not.toHaveProperty("resources");
            expect(caps).not.toHaveProperty("prompts");
        });

        test("ping returns empty object", async () => {
            await expect(client.ping()).resolves.toEqual({});
        });

        test("response never contains resultType or cacheScope (legacy era)", async () => {
            const resp = await client.ping();
            expect(resp).not.toHaveProperty("resultType");
            expect(resp).not.toHaveProperty("cacheScope");
            expect(resp).not.toHaveProperty("ttlMs");
        });
    });

    test("unsupported protocol version gets a counter-offer the v1 SDK accepts", async () => {
        // Per the 2025 spec revisions the server counter-offers its latest
        // supported version; the published v1 SDK knows 2025-11-25, accepts
        // the offer, and the connection proceeds.
        const client = new Client({ name: "bad-version-test", version: "1.0.0" });
        const transport = new StreamableHTTPClientTransport(getEndpointUrl(endpoints.minimal));
        await connectLegacy(client, transport, "2099-01-01" as LegacyVersion);
        try {
            expect(transport.protocolVersion).toBe("2025-11-25");
            await expect(client.ping()).resolves.toEqual({});
        } finally {
            await client.close();
        }
    });

    test("tools/list returns method-not-found when server has no tools capability", async () => {
        await withClient("2025-11-25", endpoints.minimal, async client => {
            await expect(client.listTools()).rejects.toMatchObject({ code: -32601 });
        });
    });

    test("resources/list returns method-not-found when server has no resources capability", async () => {
        await withClient("2025-11-25", endpoints.minimal, async client => {
            await expect(client.listResources()).rejects.toMatchObject({ code: -32601 });
        });
    });

    test("prompts/list returns method-not-found when server has no prompts capability", async () => {
        await withClient("2025-11-25", endpoints.minimal, async client => {
            await expect(client.listPrompts()).rejects.toMatchObject({ code: -32601 });
        });
    });
});
