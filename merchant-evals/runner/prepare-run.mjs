#!/usr/bin/env node
// Builds the run dir for one build: node prepare-run.mjs <plugin dir> <suite dir> <run dir>
// Copies the plugin to <run dir>/plugin, replaces its evals/ with the suite's, and removes
// the hosted server config (.mcp.json), so the only MCP servers in a run are the store
// double (evals/*/mocks/aimee) and the bundled inspector .mcpb. Fails if plugin.json
// declares any other server.
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const [pluginDir, suiteDir, runDir] = process.argv.slice(2).map((p) => p && resolve(p));
if (!runDir) { console.error('usage: prepare-run.mjs <plugin dir> <suite dir> <run dir>'); process.exit(2); }
if (existsSync(runDir) && readdirSync(runDir).length) { console.error(`${runDir} is not empty`); process.exit(2); }
const plugin = join(runDir, 'plugin');
mkdirSync(runDir, { recursive: true });
cpSync(pluginDir, plugin, { recursive: true });
rmSync(join(plugin, 'evals'), { recursive: true, force: true });
rmSync(join(plugin, '.mcp.json'), { force: true });
cpSync(join(suiteDir, 'evals'), join(plugin, 'evals'), { recursive: true });
// The suite is read-only; claude plugin eval writes results under evals/results/.
const writable = (p) => { chmodSync(p, statSync(p).mode | 0o200); if (statSync(p).isDirectory()) for (const n of readdirSync(p)) writable(join(p, n)); };
writable(join(plugin, 'evals'));
const servers = [JSON.parse(readFileSync(join(plugin, '.claude-plugin', 'plugin.json'), 'utf8')).mcpServers].flat().filter(Boolean);
const other = servers.filter((s) => typeof s !== 'string' || !s.endsWith('.mcpb'));
if (other.length) { console.error(`plugin.json declares MCP servers besides the .mcpb: ${JSON.stringify(other)}`); process.exit(1); }
console.log(`ready: ${plugin} (MCP: ${servers.join(', ')}; store double: evals/*/mocks/aimee)`);
