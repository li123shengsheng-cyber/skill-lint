# skill-lint

Validate an AI agent **SKILL.md** before you publish or install it.

A skill is only as good as its `SKILL.md`: the frontmatter is what the
agent matches on, the body is what it follows, and the links and scripts
it references are what it reaches for at run time. A typo'd `name`, a
five-word `description`, a link to a file that was never committed, a
`scripts/run.sh` that doesn't exist — each one quietly breaks the skill
for every agent that loads it.

`skill-lint` reads a `SKILL.md` (or a whole tree of them) and checks the
things that actually break skills, with **deterministic rules** — no ML,
no API calls. Same input, same output, every time: 14 rules, a 0–100
score per file, and a plain-language verdict.

From the same workshop as
[skill-guard](https://github.com/li123shengsheng-cyber/skill-guard),
[mcp-guard-cli](https://github.com/li123shengsheng-cyber/mcp-guard-cli) and
[deslop-check](https://github.com/li123shengsheng-cyber/deslop-check):
zero dependencies, a score, a verdict. `skill-guard` asks *"is this skill
safe to install?"* — `skill-lint` asks *"is this skill well-formed enough
to work at all?"*

## Install

Requires Node.js 18+.

```bash
npm install -g skill-lint
# or run it without installing:
npx skill-lint path/to/SKILL.md
# or just clone and run:
node bin/skill-lint.js path/to/SKILL.md
```

## Usage

```bash
skill-lint skills/my-skill/SKILL.md   # one file
skill-lint ~/.claude/skills           # every SKILL.md under a directory
skill-lint skills/ --json             # machine-readable output
skill-lint rules                      # list all rules
```

Exit codes: **0** = no errors, **1** = at least one error, **2** = usage
error. Warnings lower the score but never fail the run, so it drops
straight into CI as a gate for a skills repository.

### Example: a healthy skill

```console
$ skill-lint examples/valid-skill/SKILL.md
skill-lint report
----------------------------------------
  examples/valid-skill/SKILL.md (valid-skill)  ·  Verdict: ✅ PASS   Score: 100/100
    No problems found.

Summary: 1 file · 0 error(s), 0 warning(s) · Score: 100/100 · ✅ PASS
```

### Example: a broken skill

```console
$ skill-lint examples/broken-skill/SKILL.md
skill-lint report
----------------------------------------
  examples/broken-skill/SKILL.md (Broken_Skill)  ·  Verdict: ❌ FAIL   Score: 34/100
    [error][SK-04] name is lowercase-hyphen format
      file: name "Broken_Skill" is not lowercase-hyphen format
      tip: Use only lowercase letters, digits and single hyphens, e.g. name: my-skill-name (max 64 chars).
    [error][SK-05] name matches the containing directory
      file: name "Broken_Skill" ≠ directory "broken-skill"
      tip: Rename either the directory or the name field so they are identical — loaders resolve skills by directory.
    …

Summary: 1 file · 6 error(s), 2 warning(s) · Score: 34/100 · ❌ FAIL
```

## Rules

| Code | Severity | Check |
|------|----------|-------|
| SK-01 | error | Frontmatter block is present (and closed) |
| SK-02 | error | Frontmatter parses as YAML (subset parser, no guessing) |
| SK-03 | error | `name` is present |
| SK-04 | error | `name` is lowercase-hyphen format (≤ 64 chars) |
| SK-05 | error | `name` matches the containing directory name |
| SK-06 | error | `description` is present |
| SK-07 | error | `description` is at least 40 chars |
| SK-08 | warning | `description` is at most 1024 chars |
| SK-09 | error | Body is non-empty and has at least one heading |
| SK-10 | error | Relative links in the body resolve to existing files |
| SK-11 | warning | File paths in `backticks` exist (conservative: only clear relative paths with known extensions) |
| SK-12 | warning | No leftover TODO / FIXME / XXX / Lorem ipsum markers |
| SK-13 | warning | File size ≤ 100 KB (the whole file is loaded into context) |
| SK-14 | error | If the skill has `scripts/`, scripts referenced in the body exist there |

Scoring: start at 100, −10 per error, −3 per warning (per-rule caps
apply). Verdicts: ✅ PASS · ⚠️ PASS (warnings) · ❌ FAIL (any error).

Deliberate non-goals: absolute paths (`/opt/…`, `~/…`), remote URLs and
anchor-only links are never flagged — they are environment-specific, not
broken. Placeholders inside code samples are not flagged either; SK-11
only reads prose markers.

## 中文说明

给 AI 智能体的 **SKILL.md** 做上架/安装前的安检。

一个技能好不好用，全看它的 `SKILL.md`：frontmatter 是智能体匹配技能的
依据，正文是它执行时遵循的指令，里面链接的文件和引用的脚本是它运行时
真正要去找的东西。`name` 写错大小写、`description` 只有五个字、链接指
向一个从没提交过的文件、正文让运行 `scripts/run.sh` 而脚本根本不存在
——每一个都会让这个技能对所有加载它的智能体悄悄失效。

`skill-lint` 读取一个 `SKILL.md`（或一整棵目录树），用**确定性规则**
检查这些真正会让技能坏掉的东西——不用模型、不用 API，同样的输入永远
同样的输出：14 条规则，每个文件 0–100 分，附一句人话结论。

```bash
skill-lint skills/my-skill/SKILL.md   # 单个文件
skill-lint ~/.claude/skills           # 递归检查目录下所有 SKILL.md
skill-lint skills/ --json             # 机器可读输出
skill-lint rules                      # 列出全部规则
```

退出码：**0** 无错误，**1** 有错误，**2** 用法错误。警告只扣分、不让
命令失败，所以可以直接进 CI，当技能仓库的合并门禁。

规则一览：frontmatter 存在且可解析（SK-01/02）；`name` 存在、小写连字
符格式、与所在目录同名（SK-03/04/05）；`description` 存在且 40–1024
字符（SK-06/07/08）；正文非空且有标题（SK-09）；正文相对链接能找到对
应文件（SK-10）；反引号里的文件路径真实存在（SK-11，只认明确的相对路
径，宁可漏报不误报）；没有遗留的 TODO/FIXME 标记（SK-12）；文件不超
过 100 KB（SK-13，整个文件都会进上下文，太长就该拆到 references/）；
有 `scripts/` 目录时，正文引用的脚本必须真实存在（SK-14）。

评分：100 分起扣，错误 −10、警告 −3（每条规则有扣分上限）。结论：
✅ PASS · ⚠️ PASS (warnings) · ❌ FAIL（有任意错误）。

与同系列的
[skill-guard](https://github.com/li123shengsheng-cyber/skill-guard)
分工不同：skill-guard 问的是"这个技能装上安全吗"，skill-lint 问的是
"这个技能写得对不对、能不能跑起来"。

## Development

```bash
npm test   # node:test — frontmatter parser, rules, CLI (30 tests)
```

The two skills under `examples/` double as fixtures: `valid-skill` must
score 100, `broken-skill` must fail with SK-04/05/07/09/10/14 errors.

## License

MIT
