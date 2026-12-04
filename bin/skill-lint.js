#!/usr/bin/env node
'use strict';
/**
 * skill-lint — validate AI agent SKILL.md files.
 * Usage:
 *   skill-lint <file|dir> [--json]
 *   skill-lint rules
 *   skill-lint --help | --version
 * Exit codes: 0 no errors, 1 errors found, 2 usage error.
 */

const fs = require('node:fs');
const { collectSkillFiles, lintFiles, formatReport, formatRules } = require('../src/index');

const VERSION = '0.1.0';

function printHelp() {
  console.log(`skill-lint v${VERSION} — 给 SKILL.md 做一遍上架前安检
Validate AI agent SKILL.md files (frontmatter, naming, links, scripts)
before you publish or install them. Zero dependencies.

Usage:
  skill-lint <file|dir> [--json]   lint one SKILL.md, or every SKILL.md under a directory
  skill-lint rules                 list all rules
  skill-lint --help                show this help
  skill-lint --version             show version

Options:
  --json               machine-readable output

Checks (SK-01…SK-14):
  frontmatter present & parseable · name present, lowercase-hyphen,
  matches its directory · description present, 40–1024 chars ·
  body has a heading · relative links resolve · backtick paths exist ·
  no TODO/FIXME leftovers · sane file size · referenced scripts exist

Verdicts:
  ✅ PASS              no errors, no warnings
  ⚠️ PASS (warnings)   no errors, some warnings
  ❌ FAIL              at least one error

Exit codes:
  0  no errors    1  errors found    2  usage error

Examples:
  skill-lint skills/my-skill/SKILL.md
  skill-lint ~/.claude/skills
  skill-lint examples/valid-skill`);
}

function main(argv) {
  const args = argv.slice(2);

  if (args.length === 0 || args[0] === '--help' || args[0] === '-h') {
    printHelp();
    return 0;
  }
  if (args[0] === '--version' || args[0] === '-v') {
    console.log(`skill-lint v${VERSION}`);
    return 0;
  }
  if (args[0] === 'rules') {
    console.log(formatRules());
    return 0;
  }

  let json = false;
  const positional = [];
  for (const a of args) {
    if (a === '--json') json = true;
    else if (a.startsWith('--')) {
      console.error(`usage error: unknown option: ${a} (try skill-lint --help)`);
      return 2;
    } else positional.push(a);
  }
  if (positional.length !== 1) {
    console.error('usage error: give exactly one SKILL.md file or directory');
    return 2;
  }
  const target = positional[0];

  let files;
  try {
    files = collectSkillFiles(target);
  } catch (err) {
    console.error(`lint failed: cannot read ${target}: ${err.message}`);
    return 2;
  }
  if (files.length === 0) {
    console.error(`lint failed: no SKILL.md found at ${target}`);
    return 2;
  }

  const isDir = fs.statSync(target).isDirectory();
  const report = lintFiles(files, isDir ? target : undefined);
  if (json) {
    console.log(JSON.stringify({ tool: 'skill-lint', version: VERSION, ...report }, null, 2));
  } else {
    console.log(formatReport(report));
  }
  return report.summary.totalErrors > 0 ? 1 : 0;
}

process.exitCode = main(process.argv);
