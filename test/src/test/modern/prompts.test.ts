import { Client } from "@modelcontextprotocol/client";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { endpoints, getEndpointUrl } from "../config.js";

const MODERN_VERSION = "2026-07-28";

async function withModernClient<T>(
    fn: (client: Client) => Promise<T>,
): Promise<T> {
    const client = new Client(
        { name: "mcp2-test-modern-prompts", version: "1.0.0" },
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

describe("Modern v2 SDK — prompts", () => {
    test("prompts/list returns simple and with_args", async () => {
        await withModernClient(async client => {
            const { prompts } = await client.listPrompts();
            const names = prompts.map(p => p.name);
            expect(names).toContain("simple");
            expect(names).toContain("with_args");
        });
    });

    test("with_args has topic (required) and style (optional) arguments", async () => {
        await withModernClient(async client => {
            const { prompts } = await client.listPrompts();
            const wa = prompts.find(p => p.name === "with_args");
            const topic = wa?.arguments?.find(a => a.name === "topic");
            const style = wa?.arguments?.find(a => a.name === "style");
            expect(topic?.required).toBe(true);
            expect(style?.required).toBeFalsy();
        });
    });

    test("gets simple prompt — SDK auto-sends Mcp-Name header", async () => {
        await withModernClient(async client => {
            const result = await client.getPrompt({ name: "simple" });
            expect(result.messages[0].role).toBe("user");
            expect((result.messages[0].content as { text: string }).text).toBe(
                "This is a simple test prompt.",
            );
        });
    });

    test("gets with_args prompt with topic and style", async () => {
        await withModernClient(async client => {
            const result = await client.getPrompt({
                name: "with_args",
                arguments: { topic: "ABAP", style: "detailed" },
            });
            const text = (result.messages[0].content as { text: string }).text;
            expect(text).toContain("ABAP");
            expect(text).toContain("detailed");
        });
    });

    test("gets with_args prompt with default style when omitted", async () => {
        await withModernClient(async client => {
            const result = await client.getPrompt({
                name: "with_args",
                arguments: { topic: "testing" },
            });
            const text = (result.messages[0].content as { text: string }).text;
            expect(text).toContain("concise");
        });
    });

    test("unknown prompt returns invalid-params error", async () => {
        await withModernClient(async client => {
            await expect(
                client.getPrompt({ name: "no_such_prompt" }),
            ).rejects.toMatchObject({ code: -32602 });
        });
    });

    test("elicit_prompt MRTR flow completes via the SDK inputRequired driver", async () => {
        // The raw coverage tests pin the exact inputRequired wire shape; this
        // test proves interop: the SDK's reference driver must fulfil the
        // embedded elicitation and retry with requestState + inputResponses
        // without any manual legs.
        let requestedSchema: Record<string, unknown> | undefined;
        const client = new Client(
            { name: "mcp2-test-prompt-mrtr", version: "1.0.0" },
            {
                capabilities: { elicitation: {} },
                versionNegotiation: { mode: { pin: MODERN_VERSION } },
            },
        );
        client.setRequestHandler("elicitation/create", async request => {
            const params = request.params as Record<string, unknown>;
            requestedSchema = params["requestedSchema"] as Record<string, unknown>;
            return { action: "accept" as const, content: { topic: "abap" } };
        });
        const transport = new StreamableHTTPClientTransport(getEndpointUrl(endpoints.full));
        await client.connect(transport);
        try {
            const result = await client.getPrompt({ name: "elicit_prompt" });
            const text = (result.messages[0].content as { text: string }).text;
            expect(text).toContain("prompt-state-1");
            expect(requestedSchema?.["required"]).toEqual(["topic"]);
        } finally {
            await client.close();
        }
    });
});
