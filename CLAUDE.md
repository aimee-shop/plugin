# Aimee agent plugin

Notes for anyone (person or agent) editing this repository. To install and use
the plugin, see `README.md`.

## Layout

- `aimee-shop/` is the single source of truth for skills, agents, manifests
  and the MCP pointer. `aimee-shop/evals/` holds the `claude plugin eval` cases
  for the `content` skill.
- `dist/`, `.grok-plugin/marketplace.json`, `.cursor-plugin/plugin.json` and
  `.agents/plugins/marketplace.json` are generated. Do not edit them by hand.

## Commands

- `npm ci` -- install the pinned `@aimee.shop/blocks` (style reference source).
- `node scripts/build-packagings.mjs` -- regenerate the packagings. This also
  regenerates `aimee-shop/skills/content/references/{tokens,style-fields,block-parts}.md`
  from the pinned `@aimee.shop/blocks/definitions`. Commit the output with your
  change. To update the references, re-pin `@aimee.shop/blocks` in
  `package.json` and rebuild.
- `node --test scripts/*.test.mjs` -- validator and content skill
  tests.
- `npm run evals` -- run the decision evals in `aimee-shop/evals` with
  `claude plugin eval` (3 runs per case, pass at 0.6). Calls the model, so it
  runs locally, not in CI. Run it after changing a skill or an eval.
  For discovery cases, record each case's activation grader result separately
  from the answer grader. A passing unrelated comparison means zero content
  calls. Keep the explicit request separate from unprompted activation.
  Simulations grade proposed steps. To verify live order, compare the first
  content invocation with the first browser inspection and scoped content
  read in the trace. Mark missing calls unobserved.
- `node scripts/build-packagings.mjs --dev` -- write the local-only dev pack
  (marketplace and plugin `aimee-dev`, MCP at the dev gateway) to `.dev-pack/`,
  which is gitignored. Install it with `claude plugin marketplace add
  <abs path>/.dev-pack` and `claude plugin install aimee-dev@aimee-dev`. The
  validator fails when a tracked file names the dev gateway host, so the host
  is built from parts in `scripts/validate-packagings.mjs`. Never commit the
  folder or publish it.
- `node scripts/build-packagings.mjs --check` -- fail if the committed output
  is stale.
- `node --test scripts/validate-packagings.test.mjs` -- validator tests.
- `node scripts/validate-packagings.mjs` -- schema, missing-source,
  duplicate-skill and private-content checks.

## Writing skills and agents

- The `content` skill's main path resolves targets through MCP reads. The
  plugin ships no browser scripts. Do not add a reference-site matching
  workflow here.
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
