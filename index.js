// OpenCode V2 adapter. Registers this plugin's agents, commands and skills from the same
// files Claude Code uses, under the same names, so the prompts need no second copy.
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.dirname(fileURLToPath(import.meta.url))
const PREFIX = "py-micro-superpowers"

// Reads the frontmatter forms used in this repo: `key: value` and `key:` followed by `- item` lines.
export function parse(file) {
  const [, head, body] = fs.readFileSync(file, "utf8").match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/)
  const meta = {}
  let key
  for (const line of head.split(/\r?\n/)) {
    const item = line.match(/^\s+-\s+(.+)$/)
    const pair = line.match(/^([\w-]+):\s*(.*)$/)
    if (item) meta[key] = [...(meta[key] || []), item[1]]
    else if (pair) {
      key = pair[1]
      if (pair[2]) meta[key] = pair[2].replace(/^(["'])(.*)\1$/, "$2")
    }
  }
  return { file, meta, body: body.trim().replaceAll("${CLAUDE_PLUGIN_ROOT}", root) }
}

const markdown = (dir) =>
  fs
    .readdirSync(path.join(root, dir), { recursive: true })
    .filter((f) => f.endsWith(".md"))
    .sort()
    .map((f) => parse(path.join(root, dir, f)))

export function load() {
  const skills = fs
    .readdirSync(path.join(root, "skills"))
    .sort()
    .map((name) => parse(path.join(root, "skills", name, "SKILL.md")))
  return { skills, agents: markdown("agents"), commands: markdown("commands") }
}

// The prompts name Claude Code's tools; this tells the model what they are called here.
const TOOLS = `<opencode>
You are running in OpenCode. The instructions name Claude Code tools; use these instead:
- Agent tool with a \`subagent_type\` → \`subagent\` with that same name as the agent ID (\`general-purpose\` → \`general\`). Subagents run in the background, and each report wakes you separately. While any is still running, reply only with who is missing and end your turn. When the last one has reported, continue with all the results and write one complete answer.
- \`AskUserQuestion\` → \`question\`
- Skill tool → \`skill\`. IDs starting with \`${PREFIX}:\` stay as written; for \`superpowers:<name>\` use \`<name>\`.
- Worktrees: create them with \`git worktree add -b <branch> <path>\`, not \`worktree_create\`, which starts from the remote's default branch and misses local commits such as the plan.
- Bash, Edit, Write → \`shell\`, \`edit\`, \`write\` (or \`patch\`)
- \`\${CLAUDE_PLUGIN_ROOT}\` in any file you read → ${root}
</opencode>`

export function superpowersNote(skills) {
  const skill = skills.find((s) => s.id === "requesting-code-review")
  if (!skill)
    return "The required superpowers plugin is not loaded in OpenCode. If the instructions below use a `superpowers:` skill, stop and tell the user to add it: https://github.com/obra/superpowers/blob/main/.opencode/INSTALL.md"
  return `superpowers is loaded. Its baseline reviewer template is ${path.join(path.dirname(skill.path), "code-reviewer.md")}: where the instructions look it up in \`installed_plugins.json\`, use this path and skip the lookup.`
}

async function setup(ctx) {
  const { skills, agents, commands } = load()
  const models = ctx.options?.models || {}
  const skillByName = new Map(skills.map((s) => [s.meta.name, s]))

  await ctx.skill.transform((editor) => {
    for (const { file, meta, body } of skills)
      editor.add({
        id: `${PREFIX}:${meta.name}`,
        name: meta.name,
        description: meta.description,
        autoinvoke: meta["disable-model-invocation"] !== "true",
        path: file,
        content: body,
      })
  })

  await ctx.agent.transform((editor) => {
    for (const { file, meta, body } of agents)
      editor.update(`${PREFIX}:${path.basename(path.dirname(file))}:${meta.name}`, (agent) => {
        const preloaded = (meta.skills || []).map((name) => {
          const skill = skillByName.get(name)
          return `<skill name="${name}" directory="${path.dirname(skill.file)}">\n${skill.body}\n</skill>`
        })
        agent.description = meta.description
        agent.mode = "subagent"
        agent.system = [TOOLS, body, ...preloaded].join("\n\n")
        // Without a `models` option, agents use the session's model, whatever the provider.
        const [providerID, ...id] = (models[meta.model] || "").split("/")
        if (id.length) agent.model = { providerID, id: id.join("/") }
        if (meta.disallowedTools) agent.permissions.push({ action: "edit", resource: "*", effect: "deny" })
      })
  })

  await ctx.command.transform((editor) => {
    // Skills the model may not start on its own (/setup, /commit, ...) are commands too, as in Claude Code.
    for (const { meta, body } of [...commands, ...skills.filter((s) => s.meta["disable-model-invocation"] === "true")])
      editor.add({
        name: meta.name,
        description: meta.description,
        execute: async ({ sessionID, prompt, delivery }) => {
          const args = prompt.text || ""
          const text = body.includes("$ARGUMENTS")
            ? body.replaceAll("$ARGUMENTS", () => args)
            : `${body}\n\nArguments: ${args || "(none)"}`
          const listed = await ctx.skill.list()
          await ctx.session.prompt({
            ...prompt,
            sessionID,
            delivery,
            text: `${TOOLS}\n\n${superpowersNote(listed.data || listed)}\n\n${text}`,
          })
        },
      })
  })

  await ctx.mcp.transform((editor) => {
    if (!editor.get("context7")) editor.set("context7", { type: "remote", url: "https://mcp.context7.com/mcp" })
  })
}

export default { id: PREFIX, setup }
