// Disable TLS cert verification for local ABAP system (self-signed cert).
process.env["NODE_TLS_REJECT_UNAUTHORIZED"] = "0";
