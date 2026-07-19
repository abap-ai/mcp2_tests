import AjvDraft7 from "ajv";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

type ProtocolVersion = "2025-03-26" | "2025-06-18" | "2025-11-25" | "draft" | "tasks-draft";
type JsonSchema = Record<string, unknown> & { definitions?: Record<string, unknown>; $defs?: Record<string, unknown> };

const schemas = new Map<ProtocolVersion, JsonSchema>();

function loadSchema(version: ProtocolVersion): JsonSchema {
    const cached = schemas.get(version);
    if (cached) return cached;
    const path = resolve(process.cwd(), `schema/${version}/schema.json`);
    const schema = JSON.parse(readFileSync(path, "utf8")) as JsonSchema;
    schemas.set(version, schema);
    return schema;
}

export function expectSchemaConformant(
    value: unknown,
    version: ProtocolVersion,
    definition: string,
): void {
    const schema = loadSchema(version);
    const definitions = schema.$defs ?? schema.definitions ?? {};
    if (!(definition in definitions)) {
        throw new Error(`Official MCP ${version} schema has no definition ${definition}`);
    }
    const ajv = version === "2025-03-26" || version === "2025-06-18"
        ? new AjvDraft7({ allErrors: true, strict: false })
        : new Ajv2020({ allErrors: true, strict: false });
    addFormats(ajv);
    const validate = ajv.compile({
        $schema: schema.$schema as string,
        definitions: schema.definitions,
        $defs: schema.$defs,
        $ref: schema.$defs ? `#/$defs/${definition}` : `#/definitions/${definition}`,
    });
    if (!validate(value)) {
        const details = (validate.errors ?? [])
            .map(error => `${error.instancePath || "/"} ${error.message ?? "is invalid"}`)
            .join("; ");
        throw new Error(`MCP ${version} ${definition} conformance failed: ${details}`);
    }
}

/**
 * The extension schema validates the fields owned by ext-tasks. The core
 * draft owns the top-level resultType discriminator, so validate that
 * separately and remove it from the extension projection.
 */
export function expectTasksExtensionConformant(value: unknown, definition: string): void {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
        throw new Error(`MCP Tasks ${definition} must be an object`);
    }
    const extensionShape = { ...(value as Record<string, unknown>) };
    delete extensionShape.resultType;
    // The pinned ext-tasks CreateTaskResult/GetTaskResult definitions compose
    // via allOf: one branch declares _meta, the other declares the task
    // fields (taskId, status, ...) with additionalProperties: false and no
    // _meta of its own - the classic allOf + additionalProperties
    // antipattern, where ajv validates each branch independently against the
    // full instance. Any _meta at all (even a conformant ResultMetaObject
    // inherited from the core Result the extension builds on) trips that
    // branch. Not a real protocol conflict - drop it here for the same
    // reason resultType is dropped above.
    delete extensionShape._meta;
    expectSchemaConformant(extensionShape, "tasks-draft", definition);
}
