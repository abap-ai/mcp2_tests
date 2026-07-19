import { Client, SdkErrorCode } from "@modelcontextprotocol/client";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { endpoints, getEndpointUrl } from "../config.js";

const MODERN_VERSION = "2026-07-28";

async function withModernClient<T>(
    serverPath: string,
    fn: (client: Client) => Promise<T>,
): Promise<T> {
    const client = new Client(
        { name: "mcp2-test-modern-completions", version: "1.0.0" },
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

describe("Modern v2 SDK — completions", () => {
    test("prompt arg with empty prefix returns all values", async () => {
        await withModernClient(endpoints.full, async client => {
            const result = await client.complete({
                ref: { type: "ref/prompt", name: "with_args" },
                argument: { name: "topic", value: "" },
            });
            expect(result.completion.values).toContain("ABAP");
            expect(result.completion.values).toContain("MCP");
            expect(result.completion.values).toContain("AI");
        });
    });

    test("prompt arg with prefix 'AB' returns only ABAP", async () => {
        await withModernClient(endpoints.full, async client => {
            const result = await client.complete({
                ref: { type: "ref/prompt", name: "with_args" },
                argument: { name: "topic", value: "AB" },
            });
            expect(result.completion.values).toContain("ABAP");
            expect(result.completion.values).not.toContain("MCP");
            expect(result.completion.values).not.toContain("AI");
        });
    });

    test("resource template name arg with empty prefix returns text and json", async () => {
        await withModernClient(endpoints.full, async client => {
            const result = await client.complete({
                ref: { type: "ref/resource", uri: "mcp2://test/{name}" },
                argument: { name: "name", value: "" },
            });
            expect(result.completion.values).toContain("text");
            expect(result.completion.values).toContain("json");
        });
    });

    test("resource template name arg with prefix 't' returns only text", async () => {
        await withModernClient(endpoints.full, async client => {
            const result = await client.complete({
                ref: { type: "ref/resource", uri: "mcp2://test/{name}" },
                argument: { name: "name", value: "t" },
            });
            expect(result.completion.values).toContain("text");
            expect(result.completion.values).not.toContain("json");
        });
    });

    test("server without completions capability throws SdkError CapabilityNotSupported", async () => {
        const client = new Client(
            { name: "mcp2-test-modern-completions", version: "1.0.0" },
            {
                versionNegotiation: { mode: { pin: MODERN_VERSION } },
                enforceStrictCapabilities: true,
            },
        );
        const transport = new StreamableHTTPClientTransport(getEndpointUrl(endpoints.minimal));
        await client.connect(transport);
        try {
            await expect(
                client.complete({
                    ref: { type: "ref/prompt", name: "simple" },
                    argument: { name: "topic", value: "" },
                }),
            ).rejects.toMatchObject({ code: SdkErrorCode.CapabilityNotSupported });
        } finally {
            await client.close();
        }
    });
});
