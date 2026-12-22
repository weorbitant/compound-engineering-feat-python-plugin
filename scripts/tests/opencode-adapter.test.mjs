// Loads index.js against a fake OpenCode V2 context and checks what it registers.
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import plugin from "../../index.js"

const root = path.resolve(import.meta.dirname, "../..")
const count = (dir) => fs.readdirSync(path.join(root, dir), { recursive: true }).filter((f) => f.endsWith(".md")).length

async function run({ options = {}, installed = [] } = {}) {
  const skills = new Map(), agents = new Map(), commands = new Map(), mcp = new Map(), sent = []
  await plugin.setup({
    options,
    skill: { transform: async (f) => f({ add: (s) => skills.set(s.id, s) }), list: async () => ({ data: installed }) },
    agent: {
      transform: async (f) =>
        f({ update: (id, edit) => { const a = { permissions: [{ action: "*", resource: "*", effect: "allow" }] }; edit(a); agents.set(id, a) } }),
    },
    command: { transform: async (f) => f({ add: (c) => commands.set(c.name, c) }) },
    mcp: { transform: async (f) => f({ get: (n) => mcp.get(n), set: (n, c) => mcp.set(n, c) }) },
    session: { prompt: async (p) => sent.push(p) },
  })
  return { skills, agents, commands, mcp, sent }
}

const { skills, agents, commands, mcp } = await run()

assert.equal(agents.size, count("agents"))
assert.equal(skills.size, fs.readdirSync(path.join(root, "skills")).length)
const manual = [...skills.values()].filter((s) => !s.autoinvoke)
assert.equal(commands.size, count("commands") + manual.length)
assert.ok(mcp.has("context7"))

for (const [id, item] of [...agents, ...skills, ...commands]) assert.ok(item.description, `${id}: no description`)
for (const skill of skills.values()) assert.ok(!skill.content.includes("${CLAUDE_PLUGIN_ROOT}"), `${skill.id}: unresolved root`)

// Every plugin agent and skill the prompts name is registered under that exact name.
for (const dir of ["agents", "commands", "skills"])
  for (const f of fs.readdirSync(path.join(root, dir), { recursive: true }).filter((f) => f.endsWith(".md")))
    for (const [ref] of fs.readFileSync(path.join(root, dir, f), "utf8").matchAll(/py-micro-superpowers:[a-z-]+(:[a-z-]+)?(?![\w:<{-])/g))
      assert.ok(agents.has(ref) || skills.has(ref), `${dir}/${f}: ${ref} is not registered`)

const reviewer = agents.get("py-micro-superpowers:review:fastapi-reviewer")
assert.equal(reviewer.mode, "subagent")
assert.equal(reviewer.model, undefined)
assert.deepEqual(reviewer.permissions.at(-1), { action: "edit", resource: "*", effect: "deny" })
for (const name of ["fastapi-patterns", "sqlalchemy-patterns", "review-contract"]) assert.ok(reviewer.system.includes(`<skill name="${name}"`))
assert.equal(agents.get("py-micro-superpowers:workflow:pr-comment-resolver").permissions.length, 1)

const mapped = await run({ options: { models: { sonnet: "openrouter/anthropic/claude-sonnet" } } })
assert.deepEqual(mapped.agents.get("py-micro-superpowers:review:fastapi-reviewer").model, { providerID: "openrouter", id: "anthropic/claude-sonnet" })

const input = { sessionID: "s", prompt: { text: "a $& b", files: ["f"] }, delivery: "queue" }
const missing = await run()
await missing.commands.get("workflows:plan").execute(input)
assert.ok(missing.sent[0].text.includes("<input> #a $& b </input>"))
assert.ok(missing.sent[0].text.includes("superpowers plugin is not loaded"))
assert.deepEqual(missing.sent[0].files, ["f"])

const present = await run({ installed: [{ id: "requesting-code-review", path: "/sp/skills/requesting-code-review/SKILL.md" }] })
await present.commands.get("resolve-todos").execute(input)
assert.ok(present.sent[0].text.includes("/sp/skills/requesting-code-review/code-reviewer.md"))
assert.ok(present.sent[0].text.endsWith("Arguments: a $& b"))

console.log("opencode adapter ok")
