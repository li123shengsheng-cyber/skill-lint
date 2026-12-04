'use strict';
/**
 * Rule-engine tests: the valid example must pass clean, the broken example
 * must fail with the specific rule codes it was built to trigger, and
 * lintText covers the rules the examples do not.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { RULES, lintText, lintFile, collectSkillFiles, lintFiles } = require('../src/index');

const EXAMPLES = path.join(__dirname, '..', 'examples');
const VALID = path.join(EXAMPLES, 'valid-skill', 'SKILL.md');
const BROKEN = path.join(EXAMPLES, 'broken-skill', 'SKILL.md');

function codes(result) {
  return result.findings.map((f) => f.rule);
}

test('registry: 14 rules, unique codes, valid severities', () => {
  assert.equal(RULES.length, 14);
  assert.equal(new Set(RULES.map((r) => r.id)).size, RULES.length);
  for (const r of RULES) {
    assert.match(r.id, /^SK-\d{2}$/);
    assert.ok(['error', 'warning'].includes(r.severity), r.id);
    assert.ok(r.title && r.tip, r.id);
  }
});

test('valid example: passes with a perfect score', () => {
  const r = lintFile(VALID);
  assert.equal(r.errors, 0, JSON.stringify(r.findings, null, 2));
  assert.equal(r.warnings, 0, JSON.stringify(r.findings, null, 2));
  assert.equal(r.score, 100);
  assert.equal(r.verdict.key, 'PASS');
  assert.equal(r.name, 'valid-skill');
});

test('broken example: fails with the expected rule codes', () => {
  const r = lintFile(BROKEN);
  assert.ok(r.errors > 0);
  assert.equal(r.verdict.key, 'FAIL');
  const got = codes(r);
  for (const expected of ['SK-04', 'SK-05', 'SK-07', 'SK-09', 'SK-10', 'SK-14']) {
    assert.ok(got.includes(expected), `expected ${expected} in ${got.join(',')}`);
  }
  for (const warning of ['SK-11', 'SK-12']) {
    assert.ok(got.includes(warning), `expected warning ${warning} in ${got.join(',')}`);
  }
  // And the things that are fine must stay silent:
  for (const absent of ['SK-01', 'SK-02', 'SK-03', 'SK-06', 'SK-13']) {
    assert.ok(!got.includes(absent), `did not expect ${absent} in ${got.join(',')}`);
  }
  assert.ok(r.score < 60, `score should reflect 5+ errors, got ${r.score}`);
});

test('no frontmatter at all: SK-01, SK-03 and SK-06 fire', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-lint-'));
  const fp = path.join(dir, 'SKILL.md');
  const r = lintText('# Just a heading\n\nSome instructions.\n', fp);
  const got = codes(r);
  assert.ok(got.includes('SK-01'));
  assert.ok(got.includes('SK-03'));
  assert.ok(got.includes('SK-06'));
  assert.ok(!got.includes('SK-09'), 'a heading is present, SK-09 must stay silent');
});

test('unparseable frontmatter: SK-02 fires', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-lint-'));
  const fp = path.join(dir, 'SKILL.md');
  const r = lintText('---\nname: x\nthis line is not yaml\n---\n\n# T\n\nBody.\n', fp);
  assert.ok(codes(r).includes('SK-02'));
});

test('description too long: warning SK-08 only, still passes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-lint-'));
  const skillDir = path.join(dir, 'long-desc');
  fs.mkdirSync(skillDir);
  const fp = path.join(skillDir, 'SKILL.md');
  const desc = 'word '.repeat(260).trim(); // 1299 chars
  const r = lintText(`---\nname: long-desc\ndescription: ${desc}\n---\n\n# T\n\nBody text.\n`, fp);
  assert.ok(codes(r).includes('SK-08'));
  assert.equal(r.errors, 0);
  assert.equal(r.verdict.key, 'PASS_WITH_WARNINGS');
});

test('absolute and remote links are not flagged; anchors are stripped', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-lint-'));
  const skillDir = path.join(dir, 'linky');
  fs.mkdirSync(skillDir);
  fs.writeFileSync(path.join(skillDir, 'guide.md'), '# guide\n');
  const fp = path.join(skillDir, 'SKILL.md');
  const text = [
    '---',
    'name: linky',
    `description: ${'A link-heavy skill used to test the link checker behaviour properly.'.slice(0, 90)}`,
    '---',
    '',
    '# Linky',
    '',
    '[remote](https://example.com/x.md) [abs](/opt/skills/other/SKILL.md) [anchor](guide.md#part) [local](guide.md)',
    '',
  ].join('\n');
  const r = lintText(text, fp);
  assert.ok(!codes(r).includes('SK-10'), JSON.stringify(r.findings));
});

test('huge file: SK-13 size warning fires', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-lint-'));
  const skillDir = path.join(dir, 'huge');
  fs.mkdirSync(skillDir);
  const fp = path.join(skillDir, 'SKILL.md');
  const body = '# Huge\n\n' + 'padding line of text to make this file big.\n'.repeat(3000);
  const r = lintText(`---\nname: huge\ndescription: ${'x'.repeat(50)}\n---\n\n${body}`, fp);
  assert.ok(codes(r).includes('SK-13'));
  assert.equal(r.errors, 0);
});

test('collectSkillFiles: finds SKILL.md recursively, skips node_modules', () => {
  const files = collectSkillFiles(EXAMPLES);
  assert.equal(files.length, 2);
  assert.ok(files.some((f) => f.endsWith(path.join('valid-skill', 'SKILL.md'))));
  assert.ok(files.some((f) => f.endsWith(path.join('broken-skill', 'SKILL.md'))));
  // a single file target is returned as-is
  assert.deepEqual(collectSkillFiles(VALID), [VALID]);
});

test('lintFiles summary: counts errors across files', () => {
  const report = lintFiles(collectSkillFiles(EXAMPLES), EXAMPLES);
  assert.equal(report.summary.filesScanned, 2);
  assert.equal(report.summary.filesPassed, 1);
  assert.equal(report.summary.filesFailed, 1);
  assert.ok(report.summary.totalErrors > 0);
  assert.equal(report.summary.worstScore, Math.min(...report.files.map((f) => f.score)));
});
