import { Client } from "@modelcontextprotocol/client";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { endpoints, getEndpointUrl } from "../config.js";

const MODERN_VERSION = "2026-07-28";

async function withModernClient<T>(
    fn: (client: Client) => Promise<T>,
): Promise<T> {
    const client = new Client(
        { name: "mcp2-test-modern-resources", version: "1.0.0" },
        { versionNegotiation: { mode: { pin: MODERN_VERSION } } },
    );
    const transport = new StreamableHTTPClientTransport(getEndpointUrl(endpoints.full));
    await client.connect(transport);
    try {
        return await fn(client);
    } finally {
        await client.close();
    }
}

describe("Modern v2 SDK — resources", () => {
    test("resources/list returns text and json resources", async () => {
        await withModernClient(async client => {
            const { resources } = await client.listResources();
            const uris = resources.map(r => r.uri);
            expect(uris).toContain("mcp2://test/text");
            expect(uris).toContain("mcp2://test/json");
        });
    });

    test("resource list items have uri, name, mimeType", async () => {
        await withModernClient(async client => {
            const { resources } = await client.listResources();
            for (const r of resources) {
                expect(r.uri).toBeTruthy();
                expect(r.name).toBeTruthy();
                expect(r.mimeType).toBeTruthy();
            }
        });
    });

    test("reads the text resource — SDK auto-sends Mcp-Name = URI", async () => {
        await withModernClient(async client => {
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
        await withModernClient(async client => {
            const { contents } = await client.readResource({ uri: "mcp2://test/json" });
            expect(contents).toHaveLength(1);
            expect((contents[0] as { mimeType: string }).mimeType).toBe("application/json");
            expect((contents[0] as { text: string }).text).toContain('"key"');
        });
    });

    test("unknown resource returns invalid-params error", async () => {
        await withModernClient(async client => {
            await expect(
                client.readResource({ uri: "mcp2://other/no-such-resource" }),
            ).rejects.toMatchObject({ code: -32602 });
        });
    });

    test("resources/templates/list returns the mcp2://test/{name} template", async () => {
        await withModernClient(async client => {
            const { resourceTemplates } = await client.listResourceTemplates();
            const tmpl = resourceTemplates.find(t => t.uriTemplate === "mcp2://test/{name}");
            expect(tmpl).toBeDefined();
            expect(tmpl?.name).toBe("test-by-name");
        });
    });

    test("reads a resource via template URI — name is echoed back as text", async () => {
        await withModernClient(async client => {
            const { contents } = await client.readResource({ uri: "mcp2://test/hello" });
            expect(contents).toHaveLength(1);
            expect((contents[0] as { text: string }).text).toContain("hello");
        });
    });
});
