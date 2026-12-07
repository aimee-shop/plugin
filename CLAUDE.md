# Aimee agent plugin

Notes for anyone (person or agent) editing this repository. To install and use
the plugin, see `README.md`.

## Layout

- `aimee-shop/` is the single source of truth for skills, agents, manifests
  and the MCP pointer.
- `dist/`, `.grok-plugin/marketplace.json`, `.cursor-plugin/plugin.json` and
  `.agents/plugins/marketplace.json` are generated. Do not edit them by hand.

## Commands

- `node scripts/build-packagings.mjs` -- regenerate the packagings. Commit the
  output with your change.
- `node scripts/build-packagings.mjs --check` -- fail if the committed output
  is stale.
- `node --test scripts/validate-packagings.test.mjs` -- validator tests.
- `node scripts/validate-packagings.mjs` -- schema, missing-source,
  duplicate-skill and private-content checks.

## Writing skills and agents

- Keep skills client-agnostic. Claude Code specifics go in parentheses.
- Cross-reference a skill as "the `<name>` skill (`/aimee:<name>`)", or
  ", `/aimee:<name>`" when already inside parentheses. The generator strips
  the slash form for other clients.
- Skills must not depend on agents: only the Claude Code and Grok packagings
  carry them.
- The MCP server URL is the literal `https://mcp.aimee.shop/mcp`. No
  packaging sets MCP headers or reads environment variables: Claude Desktop
  treats a header in `.mcp.json` as a required field and blocks install.
  Scope comes from sign-in and `set_scope`.
- `search_knowledge` and the `sdk_*` tools can be disabled on a deployment.
  Skills fall back to docs.aimee.shop or the admin.
- Everything here is public. Use aimee.shop hosts only, and no secrets.

## Versions

On every content change, bump the version in both
`.claude-plugin/marketplace.json` and
`aimee-shop/.claude-plugin/plugin.json`, rebuild, and update the version in the
Status section of `README.md`. Clients keep cached content when the version is
unchanged.
