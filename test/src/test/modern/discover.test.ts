import { Client } from "@modelcontextprotocol/client";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { endpoints, getEndpointUrl } from "../config.js";

const MODERN_VERSION = "2026-07-28";

function makeModernClient(serverPath: string): { client: Client; transport: StreamableHTTPClientTransport } {
    const client = new Client(
        { name: "mcp2-test-modern", version: "1.0.0" },
        { versionNegotiation: { mode: { pin: MODERN_VERSION } } },
    );
    const transport = new StreamableHTTPClientTransport(getEndpointUrl(serverPath));
    return { client, transport };
}

async function withModernClient<T>(
    serverPath: string,
    fn: (client: Client) => Promise<T>,
): Promise<T> {
    const { client, transport } = makeModernClient(serverPath);
    await client.connect(transport);
    try {
        return await fn(client);
    } finally {
        await client.close();
    }
}

// Generic protocol tests use demoBasic — always deployed.
describe("Modern v2 SDK — server/discover (generic)", () => {
    test("connects via server/discover (modern era)", async () => {
        await withModernClient(endpoints.demoBasic, async client => {
            const discoverResult = client.getDiscoverResult();
            expect(discoverResult).toBeDefined();
        });
    });

    test("discover result contains supported versions including modern", async () => {
        await withModernClient(endpoints.demoBasic, async client => {
            const result = client.getDiscoverResult();
            expect(result?.supportedVersions).toContain(MODERN_VERSION);
            expect(result?.supportedVersions).toContain("2025-11-25");
        });
    });

    test("serverInfo has name and version after discover", async () => {
        await withModernClient(endpoints.demoBasic, async client => {
            expect(client.getServerVersion()?.name).toBeTruthy();
            expect(client.getServerVersion()?.version).toBeTruthy();
        });
    });

    // Note: `ping` is removed in protocol revision 2026-07-28 (deleted vocabulary).
    // It is tested at the raw HTTP level in raw/http.test.ts instead.

    test("no stateful session on modern connection (stateless server)", async () => {
        const { client, transport } = makeModernClient(endpoints.demoBasic);
        await client.connect(transport);
        try {
            expect((transport as { sessionId?: string }).sessionId).toBeUndefined();
        } finally {
            await client.close();
        }
    });
});

// Tests below require ZCL_MCP2_TEST_MINIMAL / ZCL_MCP2_TEST_FULL to be deployed.
describe("Modern v2 SDK — TEST server specific (requires deployment)", () => {
    test("minimal server name is mcp2-test-minimal", async () => {
        await withModernClient(endpoints.minimal, async client => {
            expect(client.getServerVersion()?.name).toBe("mcp2-test-minimal");
            expect(client.getServerVersion()?.version).toBe("1.0.0");
        });
    });

    test("minimal server capabilities are empty (no tools/resources/prompts)", async () => {
        await withModernClient(endpoints.minimal, async client => {
            const caps = client.getServerCapabilities();
            expect(caps).not.toHaveProperty("tools");
            expect(caps).not.toHaveProperty("resources");
            expect(caps).not.toHaveProperty("prompts");
        });
    });

    test("full server exposes tools, resources, prompts, and completions capabilities", async () => {
        await withModernClient(endpoints.full, async client => {
            const caps = client.getServerCapabilities();
            expect(caps).toHaveProperty("tools");
            expect(caps).toHaveProperty("resources");
            expect(caps).toHaveProperty("prompts");
            expect(caps).not.toHaveProperty("logging");
            expect(caps).not.toHaveProperty("roots");
            expect(caps?.tools).not.toHaveProperty("listChanged");
            expect(caps?.prompts).not.toHaveProperty("listChanged");
            expect(caps?.resources).not.toHaveProperty("listChanged");
            expect(caps?.resources).not.toHaveProperty("subscribe");
        });
    });

    test("instructions are returned by the full server", async () => {
        await withModernClient(endpoints.full, async client => {
            const instructions = client.getInstructions();
            expect(instructions).toBeTruthy();
        });
    });

    test("serverInfo.icons surface in discover", async () => {
        await withModernClient(endpoints.full, async client => {
            const serverInfo = client.getServerVersion() as {
                icons?: { src: string; mimeType?: string; sizes?: string[]; theme?: string }[];
            };
            expect(serverInfo.icons).toEqual([
                {
                    src: "https://example.com/mcp2/icon.png",
                    mimeType: "image/png",
                    sizes: ["48x48", "96x96"],
                    theme: "light",
                },
                {
                    src: "https://example.com/mcp2/icon-dark.svg",
                    theme: "dark",
                },
            ]);
        });
    });
});
