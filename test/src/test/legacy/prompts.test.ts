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
    const client = new Client({ name: `legacy-prompts-${version}`, version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(getEndpointUrl(endpoints.full));
    await connectLegacy(client, transport, version);
    try {
        return await fn(client);
    } finally {
        await client.close();
    }
}

describe("Legacy SDK compatibility — prompts", () => {
    describe.each(legacyVersions)("protocol %s", version => {
        test("prompts/list returns simple and with_args", async () => {
            await withClient(version, async client => {
                const { prompts } = await client.listPrompts();
                const names = prompts.map(p => p.name);
                expect(names).toContain("simple");
                expect(names).toContain("with_args");
            });
        });

        test("with_args prompt has topic (required) and style (optional) arguments", async () => {
            await withClient(version, async client => {
                const { prompts } = await client.listPrompts();
                const wa = prompts.find(p => p.name === "with_args");
                expect(wa?.arguments).toBeDefined();
                const topic = wa?.arguments?.find(a => a.name === "topic");
                const style = wa?.arguments?.find(a => a.name === "style");
                expect(topic?.required).toBe(true);
                expect(style?.required).toBeFalsy();
            });
        });

        test("gets the simple prompt", async () => {
            await withClient(version, async client => {
                const result = await client.getPrompt({ name: "simple" });
                expect(result.messages).toHaveLength(1);
                expect(result.messages[0].role).toBe("user");
                expect((result.messages[0].content as { text: string }).text).toBe(
                    "This is a simple test prompt.",
                );
            });
        });

        test("gets with_args prompt interpolated with topic and style", async () => {
            await withClient(version, async client => {
                const result = await client.getPrompt({
                    name: "with_args",
                    arguments: { topic: "ABAP", style: "detailed" },
                });
                expect(result.messages[0].role).toBe("user");
                const text = (result.messages[0].content as { text: string }).text;
                expect(text).toContain("ABAP");
                expect(text).toContain("detailed");
            });
        });

        test("gets with_args prompt with required topic and default style", async () => {
            await withClient(version, async client => {
                const result = await client.getPrompt({
                    name: "with_args",
                    arguments: { topic: "testing" },
                });
                const text = (result.messages[0].content as { text: string }).text;
                expect(text).toContain("testing");
                expect(text).toContain("concise");
            });
        });

        test("unknown prompt returns invalid-params error", async () => {
            await withClient(version, async client => {
                await expect(
                    client.getPrompt({ name: "no_such_prompt" }),
                ).rejects.toMatchObject({ code: -32602 });
            });
        });
    });
});
