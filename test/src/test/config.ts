export function getMcpBaseUrl(): URL {
    return new URL(process.env.MCP2_BASE_URL ?? "http://172.26.128.1:8000/zmcp2");
}

export function getEndpointUrl(path: string): URL {
    const baseUrl = getMcpBaseUrl();
    const normalizedBase = baseUrl.toString().endsWith("/") ? baseUrl.toString() : `${baseUrl.toString()}/`;
    const normalizedPath = path.startsWith("/") ? path.slice(1) : path;
    return new URL(normalizedPath, normalizedBase);
}

export const endpoints = {
    minimal:  "/TEST/MINIMAL",
    full:     "/TEST/FULL",
    schemas:  "/TEST/SCHEMAS",
    // Both served by ZCL_MCP2_TEST_AUTH; it grants ALLOWED and denies DENIED.
    allowed:  "/TEST/ALLOWED",
    denied:   "/TEST/DENIED",
    demoBasic: "/DEMO/BASIC",
    demoWf:   "/DEMO/WF",
} as const;
