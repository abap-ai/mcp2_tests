import { Client } from "@modelcontextprotocol/client";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { endpoints, getEndpointUrl } from "../config.js";

const MODERN_VERSION = "2026-07-28";

async function withSchemaClient<T>(fn: (client: Client) => Promise<T>): Promise<T> {
    const client = new Client(
        { name: "mcp2-test-modern-schemas", version: "1.0.0" },
        { versionNegotiation: { mode: { pin: MODERN_VERSION } } },
    );
    const transport = new StreamableHTTPClientTransport(getEndpointUrl(endpoints.schemas));
    await client.connect(transport);
    try {
        return await fn(client);
    } finally {
        await client.close();
    }
}

type JsonSchema = {
    type?: string;
    properties?: Record<string, JsonSchema>;
    required?: string[];
    additionalProperties?: boolean;
    items?: JsonSchema;
    pattern?: string;
    minItems?: number;
    maxItems?: number;
};

describe("Modern v2 SDK — schema integration", () => {
    test("advertises dedicated complex, wide, deep, and DDIC schemas", async () => {
        await withSchemaClient(async client => {
            const { tools } = await client.listTools();
            expect(tools.map(tool => tool.name)).toEqual([
                "schema_complex",
                "schema_wide",
                "schema_deep",
                "schema_ddic",
            ]);
        });
    });

    test("complex schema exposes closed nested objects and constrained arrays", async () => {
        await withSchemaClient(async client => {
            const { tools } = await client.listTools();
            const schema = tools.find(tool => tool.name === "schema_complex")
                ?.inputSchema as JsonSchema;
            expect(schema.additionalProperties).toBe(false);
            expect(schema.required).toEqual(expect.arrayContaining(["code", "quantity", "metadata"]));
            expect(schema.properties?.code).toMatchObject({
                type: "string",
                pattern: "^[A-Z]+$",
            });
            expect(schema.properties?.tags).toMatchObject({
                type: "array",
                minItems: 1,
                maxItems: 4,
                items: { type: "string", pattern: "^[a-z]+$" },
            });
            expect(schema.properties?.metadata?.additionalProperties).toBe(false);
            expect(schema.properties?.records?.items?.additionalProperties).toBe(false);
        });
    });

    test("accepts a valid complex payload", async () => {
        await withSchemaClient(async client => {
            const result = await client.callTool({
                name: "schema_complex",
                arguments: {
                    code: "ABC",
                    quantity: 5,
                    ratio: 0.25,
                    enabled: true,
                    tags: ["one", "two"],
                    metadata: { owner: "tester", audit: { created_on: "20260712" } },
                    records: [{ id: "R1", value: 0 }],
                },
            });
            expect(result.isError).toBeFalsy();
        });
    });

    test.each([
        ["pattern", { code: "abc", quantity: 5, metadata: { owner: "tester" } }],
        ["integer bound", { code: "ABC", quantity: 0, metadata: { owner: "tester" } }],
        ["required nested field", { code: "ABC", quantity: 5, metadata: {} }],
        ["additional property", { code: "ABC", quantity: 5, metadata: { owner: "tester" }, extra: true }],
        ["array item pattern", { code: "ABC", quantity: 5, metadata: { owner: "tester" }, tags: ["BAD"] }],
        ["array object shape", {
            code: "ABC",
            quantity: 5,
            metadata: { owner: "tester" },
            records: [{ id: "R1", value: 1, extra: true }],
        }],
    ])("rejects complex payload violating %s", async (_caseName, args) => {
        await withSchemaClient(async client => {
            const result = await client.callTool({ name: "schema_complex", arguments: args });
            expect(result.isError).toBe(true);
            expect(result.content?.[0]).toMatchObject({
                type: "text",
                text: expect.stringContaining("Invalid tool input"),
            });
        });
    });

    test("wide schema contains 120 typed properties and rejects extras", async () => {
        await withSchemaClient(async client => {
            const { tools } = await client.listTools();
            const schema = tools.find(tool => tool.name === "schema_wide")
                ?.inputSchema as JsonSchema;
            expect(Object.keys(schema.properties ?? {})).toHaveLength(120);
            expect(schema.properties?.field_1?.type).toBe("string");
            expect(schema.properties?.field_2?.type).toBe("integer");
            const result = await client.callTool({
                name: "schema_wide",
                arguments: { field_1: "ok", field_2: 2, field_121: "unknown" },
            });
            expect(result.isError).toBe(true);
        });
    });

    test("deep schema retains every required level and validates the leaf", async () => {
        await withSchemaClient(async client => {
            const { tools } = await client.listTools();
            const schema = tools.find(tool => tool.name === "schema_deep")
                ?.inputSchema as JsonSchema;
            let cursor = schema;
            for (let level = 1; level <= 8; level += 1) {
                expect(cursor.required).toContain(`level_${level}`);
                cursor = cursor.properties?.[`level_${level}`] as JsonSchema;
                expect(cursor.additionalProperties).toBe(false);
            }
            expect(cursor.properties?.leaf).toMatchObject({ type: "string", pattern: "^done$" });

            let argumentsValue: Record<string, unknown> = { leaf: "done" };
            for (let level = 8; level >= 1; level -= 1) {
                argumentsValue = { [`level_${level}`]: argumentsValue };
            }
            const result = await client.callTool({ name: "schema_deep", arguments: argumentsValue });
            expect(result.isError).toBeFalsy();
        });
    });

    test("DDIC schema maps ZMCP2_SERVERS fields, keys, lengths, and override name", async () => {
        await withSchemaClient(async client => {
            const { tools } = await client.listTools();
            const schema = tools.find(tool => tool.name === "schema_ddic")
                ?.inputSchema as JsonSchema;
            expect(schema.required).toEqual(expect.arrayContaining(["client", "area", "server"]));
            expect(schema.properties).toEqual(expect.objectContaining({
                client: expect.objectContaining({ type: "string" }),
                area: expect.objectContaining({ type: "string" }),
                server: expect.objectContaining({ type: "string" }),
                handler_class: expect.objectContaining({ type: "string" }),
            }));
            expect(schema.properties).not.toHaveProperty("class");
        });
    });
});
