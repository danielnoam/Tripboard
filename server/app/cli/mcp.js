#!/usr/bin/env node
// Tripboard as an MCP server (stdio), so an AI chat can read and plan your
// trips. It reads and writes the GitHub sync repo, as the CLI does; the
// apps pick changes up on their next sync. Its tools are cli/tools.js, the
// same list the CLI is made from. No dependencies.
//
// In a client's config (Claude Desktop, Claude Code, …):
//   { "command": "node", "args": ["/path/to/Tripboard/cli/mcp.js"],
//     "env": { "TRIPBOARD_TOKEN": "github_pat_…", "TRIPBOARD_REPO": "you/tripboard-data" } }
//
// Tools are added, never renamed or removed, so a chat's tools keep working.
const core = require("./core");
const { TOOLS, run, destructive } = require("./tools");
const mcp = require("../src/keel/mcp.js");

const VERSION = "0.2.0";

// A tool's input schema: its arguments the MCP side takes.
function schema(t) {
  const args = t.args.filter(([, , o = {}]) => o.mcp !== false);
  return { type: "object", properties: Object.fromEntries(args.map(([k, s]) => [k, s])), required: args.filter(([, , o = {}]) => o.req).map(([k]) => k) };
}

// What tools/list gives: each tool's name, description, input schema, and
// annotations (readOnlyHint for reads, destructiveHint for anything that
// deletes, removes or replaces), which clients use to skip or ask before a call.
const LIST = TOOLS.map((t) => ({ name: t.tool, description: t.description + (destructive(t) ? " Works only while the app's Settings › AI tools › Let AI tools delete is on (off at first); no tool can turn it on." : ""), inputSchema: schema(t),
  annotations: { readOnlyHint: t.kind === "read", destructiveHint: destructive(t), openWorldHint: ["find_location", "import_places", "publish_trip", "unpublish_trip", "copy_published"].includes(t.tool) } }));

// What the AI may be served with: the sync repo in env, or a fetch of its own
// (server/mcp.js). `write`, for that one and the tests, is given each reply as a line.
function server({ env = process.env, fetch, write, googleList, published } = {}) {
  let tb = null;
  const conn = () => tb || (tb = core.open({ token: env.TRIPBOARD_TOKEN, repo: env.TRIPBOARD_REPO, branch: env.TRIPBOARD_BRANCH, fetch }));
  const s = mcp.create({
    name: "tripboard", title: "Tripboard", version: VERSION, tools: LIST,
    instructions: "Tripboard's trips, places, expenses, files, people and categories, from the person's GitHub sync repo. Changes reach their devices on the next sync. Ask before deleting anything or restoring a backup.",
    async call(name, args) {
      const tool = TOOLS.find((t) => t.tool === name);
      if (!tool) throw mcp.error(-32602, "Unknown tool " + name);
      try { return mcp.text(JSON.stringify(await run(conn(), tool, args, "mcp", { ...env, fetch, googleList, published }), null, 1)); }
      catch (e) { return mcp.refused(e); }
    },
  });
  const handle = async (msg) => { const r = await s.handle(msg); if (r && write) write(JSON.stringify(r) + "\n"); return r; };
  return { handle, TOOLS: LIST };
}

if (require.main === module) mcp.stdio(server());
module.exports = { server, schema, TOOLS: LIST };
