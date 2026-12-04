'use strict';
/**
 * CLI tests: run bin/skill-lint.js as a child process and check exit codes
 * and output shape.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const BIN = path.join(__dirname, '..', 'bin', 'skill-lint.js');
const EXAMPLES = path.join(__dirname, '..', 'examples');
const VALID = path.join(EXAMPLES, 'valid-skill', 'SKILL.md');
const BROKEN = path.join(EXAMPLES, 'broken-skill', 'SKILL.md');

function run(args) {
  return spawnSync(process.execPath, [BIN, ...args], { encoding: 'utf8' });
}

test('cli: valid skill exits 0 and reports PASS', () => {
  const r = run([VALID]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /PASS/);
  assert.match(r.stdout, /Score: 100\/100/);
});

test('cli: broken skill exits 1 and names the failing rules', () => {
  const r = run([BROKEN]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stdout, /FAIL/);
  assert.match(r.stdout, /SK-04/);
  assert.match(r.stdout, /SK-10/);
});

test('cli: directory run lints every SKILL.md and prints a summary', () => {
  const r = run([EXAMPLES]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /Summary: 2 file\(s\)/);
  assert.match(r.stdout, /1 passed · 1 failed/);
});

test('cli: --json output parses and carries the summary', () => {
  const r = run([EXAMPLES, '--json']);
  assert.equal(r.status, 1);
  const parsed = JSON.parse(r.stdout);
  assert.equal(parsed.tool, 'skill-lint');
  assert.equal(parsed.summary.filesScanned, 2);
  assert.equal(parsed.files.length, 2);
});

test('cli: --json on the valid skill exits 0', () => {
  const r = run([VALID, '--json']);
  assert.equal(r.status, 0);
  assert.equal(JSON.parse(r.stdout).summary.totalErrors, 0);
});

test('cli: missing path is a usage error (exit 2)', () => {
  const r = run([path.join(EXAMPLES, 'does-not-exist')]);
  assert.equal(r.status, 2);
});

test('cli: no SKILL.md under target is a usage error (exit 2)', () => {
  const r = run([path.join(EXAMPLES, 'valid-skill', 'references')]);
  assert.equal(r.status, 2);
});

test('cli: rules subcommand lists all 14 rules', () => {
  const r = run(['rules']);
  assert.equal(r.status, 0);
  for (let n = 1; n <= 14; n++) {
    assert.match(r.stdout, new RegExp(`SK-${String(n).padStart(2, '0')}`));
  }
});

test('cli: --help and --version work', () => {
  assert.equal(run(['--help']).status, 0);
  assert.match(run(['--help']).stdout, /skill-lint/);
  assert.match(run(['--version']).stdout, /skill-lint v0\.1\.0/);
  assert.equal(run(['--bogus']).status, 2);
});
