#!/usr/bin/env bash
set -euo pipefail

repo="modelcontextprotocol/modelcontextprotocol"
ref="${1:-main}"
tasks_repo="modelcontextprotocol/ext-tasks"
tasks_ref="${2:-main}"
root="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

commit="$(curl -fsSL "https://api.github.com/repos/$repo/commits/$ref" | sed -n 's/  "sha": "\([0-9a-f]*\)",/\1/p' | head -1)"
test "${#commit}" -eq 40
tasks_commit="$(curl -fsSL "https://api.github.com/repos/$tasks_repo/commits/$tasks_ref" | sed -n 's/  "sha": "\([0-9a-f]*\)",/\1/p' | head -1)"
test "${#tasks_commit}" -eq 40

for version in 2025-03-26 2025-06-18 2025-11-25 draft; do
  mkdir -p "$tmp/$version"
  curl -fsSL "https://raw.githubusercontent.com/$repo/$commit/schema/$version/schema.json" \
    -o "$tmp/$version/schema.json"
  node -e 'const s=require(process.argv[1]); if (!s["$schema"]) process.exit(1)' "$tmp/$version/schema.json"
done

mkdir -p "$tmp/tasks-draft"
curl -fsSL "https://raw.githubusercontent.com/$tasks_repo/$tasks_commit/schema/draft/schema.json" \
  -o "$tmp/tasks-draft/schema.json"
node -e 'const s=require(process.argv[1]); if (!s["$schema"]) process.exit(1)' "$tmp/tasks-draft/schema.json"

echo "Resolved $ref to $commit"
echo "Resolved ext-tasks $tasks_ref to $tasks_commit"
sha256sum "$tmp"/*/schema.json

for version in 2025-03-26 2025-06-18 2025-11-25 draft; do
  mkdir -p "$root/schema/$version"
  cp "$tmp/$version/schema.json" "$root/schema/$version/schema.json"
done
mkdir -p "$root/schema/tasks-draft"
cp "$tmp/tasks-draft/schema.json" "$root/schema/tasks-draft/schema.json"

h0326="$(sha256sum "$tmp/2025-03-26/schema.json" | cut -d' ' -f1)"
h0618="$(sha256sum "$tmp/2025-06-18/schema.json" | cut -d' ' -f1)"
h1125="$(sha256sum "$tmp/2025-11-25/schema.json" | cut -d' ' -f1)"
hdraft="$(sha256sum "$tmp/draft/schema.json" | cut -d' ' -f1)"
htasks="$(sha256sum "$tmp/tasks-draft/schema.json" | cut -d' ' -f1)"
node -e '
const fs = require("node:fs");
const [path, commit, tasksCommit, h0326, h0618, h1125, hdraft, htasks] = process.argv.slice(1);
const pin = {
  repository: "https://github.com/modelcontextprotocol/modelcontextprotocol",
  commit,
  retrievedAt: new Date().toISOString().slice(0, 10),
  files: {
    "2025-03-26/schema.json": h0326,
    "2025-06-18/schema.json": h0618,
    "2025-11-25/schema.json": h1125,
    "draft/schema.json": hdraft
  },
  extensions: {
    "io.modelcontextprotocol/tasks": {
      repository: "https://github.com/modelcontextprotocol/ext-tasks",
      commit: tasksCommit,
      files: { "tasks-draft/schema.json": htasks }
    }
  }
};
fs.writeFileSync(path, JSON.stringify(pin, null, 2) + "\n");
' "$root/schema/pin.json" "$commit" "$tasks_commit" "$h0326" "$h0618" "$h1125" "$hdraft" "$htasks"

echo "Updated core and ext-tasks schema snapshots plus schema/pin.json; review the resulting diff before committing."
