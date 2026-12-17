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

- `npm ci` -- install the locked build, test and inspection dependencies.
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
  which is gitignored. It shares the public version and inspection bundle.
  Use the local marketplace with `claude plugin marketplace add
  <abs path>/.dev-pack` and `claude plugin install aimee-dev@aimee-dev`. The
  validator fails when a tracked file names the dev gateway host, so the host
  is built from parts in `scripts/validate-packagings.mjs`. Never commit the
  folder or publish it.
- Run `scripts/smoke-dev-package.mjs` with Node against both internal test
  archives in .dev-pack/ and .public-pack/ using Chrome or Edge.
  Never publish the archives. Commit the generated Claude bundle.
  Run `npm run typecheck` and `npm run test:inspection` for the TypeScript
  source (Node 24). Claude ships native launchers, with release pins in
  `scripts/inspection-release.json`. Builds and fixture tests work offline.
  To refresh, authenticate the release SHASUMS256.txt against Node's release
  keys, then run `python3 scripts/prepare-inspection-runtime.py VERSION SHASUMS256.txt`.
  Review the official archive and executable hashes and license.
  After a pin or Windows launcher change, use .NET SDK 8.0.428 on the build
  machine. Run `node scripts/build-packagings.mjs --refresh-launcher CSC REFS`
  with absolute paths to the SDK's Roslyn/bincore/csc.dll and the .NET
  Framework 4.8 reference directory (Microsoft.NETFramework.ReferenceAssemblies.net48
  1.0.3). Commit the changed digest and MCPB. Normal builds verify and reuse
  the compiled launcher inside the MCPB. Rebuild both packages. Test cold and offline starts on both Mac CPUs and Windows x64.
- `node scripts/build-packagings.mjs --check` -- fail if the committed output
  is stale.
- `node --test scripts/validate-packagings.test.mjs` -- validator tests.
- `node scripts/validate-packagings.mjs` -- schema, missing-source,
  duplicate-skill and private-content checks.

## Writing skills and agents

- The `content` skill's main path resolves targets through MCP reads. The
  public Claude and Dev builds share the bundled helper and inspection.md.
  Keep the browser fallback in every format. Other formats stay hosted-only.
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
