'use strict';
/**
 * skill-lint — core: lint SKILL.md files against the SK-01…SK-14 rules,
 * score each file 0–100, collect SKILL.md files from a path, format reports.
 * Zero dependencies, Node.js 18+.
 */

const fs = require('node:fs');
const path = require('node:path');
const { splitFrontmatter, parseFrontmatter } = require('./frontmatter');
const { RULES, SEVERITY_POINTS, MAX_FINDINGS_PER_RULE } = require('./rules');

const VERDICTS = [
  { key: 'PASS', label: '✅ PASS' },
  { key: 'PASS_WITH_WARNINGS', label: '⚠️ PASS (warnings)' },
  { key: 'FAIL', label: '❌ FAIL' },
];

function verdictFor(errors, warnings) {
  if (errors > 0) return VERDICTS[2];
  if (warnings > 0) return VERDICTS[1];
  return VERDICTS[0];
}

function buildContext(text, filePath) {
  const dir = path.dirname(path.resolve(filePath));
  const split = splitFrontmatter(text);
  const fm = split.present && !split.unclosed
    ? parseFrontmatter(split.raw)
    : { data: {}, error: null };
  return {
    filePath,
    dir,
    dirName: path.basename(dir),
    text,
    sizeBytes: Buffer.byteLength(text, 'utf8'),
    split,
    fm,
  };
}

/** Lint one SKILL.md's text. `filePath` anchors relative references. */
function lintText(text, filePath) {
  const ctx = buildContext(text, filePath);
  const findings = [];
  for (const rule of RULES) {
    let hits = null;
    try {
      hits = rule.check(ctx);
    } catch {
      hits = null; // a broken rule must never crash the lint
    }
    if (!hits || hits.length === 0) continue;
    for (const hit of hits.slice(0, MAX_FINDINGS_PER_RULE)) {
      findings.push({
        rule: rule.id,
        severity: rule.severity,
        points: SEVERITY_POINTS[rule.severity],
        title: rule.title,
        tip: rule.tip,
        line: hit.line ?? null,
        evidence: hit.evidence,
      });
    }
  }
  const errors = findings.filter((f) => f.severity === 'error').length;
  const warnings = findings.length - errors;
  const deducted = findings.reduce((sum, f) => sum + f.points, 0);
  const score = Math.max(0, 100 - deducted);
  return {
    path: filePath,
    name: typeof ctx.fm.data.name === 'string' ? ctx.fm.data.name : null,
    score,
    verdict: verdictFor(errors, warnings),
    errors,
    warnings,
    findings,
    stats: { bytes: ctx.sizeBytes, lines: text.split('\n').length },
  };
}

function lintFile(filePath, displayName) {
  const text = fs.readFileSync(filePath, 'utf8');
  const result = lintText(text, filePath);
  if (displayName) result.path = displayName;
  return result;
}

// ---------------------------------------------------------------------------
// File collection
// ---------------------------------------------------------------------------

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'coverage', '.next']);

/**
 * Resolve a file-or-directory target into SKILL.md paths (sorted).
 * A file target is linted as-is, whatever its name; a directory target is
 * walked recursively for files named exactly SKILL.md.
 */
function collectSkillFiles(target) {
  const stat = fs.statSync(target); // throws on missing target — caller handles
  if (stat.isFile()) return [target];
  if (!stat.isDirectory()) return [];
  const out = [];
  const walk = (dir) => {
    const entries = fs
      .readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) walk(full);
      } else if (e.isFile() && e.name === 'SKILL.md') {
        out.push(full);
      }
    }
  };
  walk(target);
  return out;
}

/** Lint many files and build the summary. */
function lintFiles(filePaths, displayBase) {
  const files = filePaths.map((fp) => {
    const display = displayBase ? path.relative(displayBase, fp) || fp : fp;
    return lintFile(fp, display);
  });
  const totalErrors = files.reduce((n, f) => n + f.errors, 0);
  const totalWarnings = files.reduce((n, f) => n + f.warnings, 0);
  const avgScore = files.length
    ? Math.round(files.reduce((n, f) => n + f.score, 0) / files.length)
    : 100;
  const worstScore = files.length ? Math.min(...files.map((f) => f.score)) : 100;
  return {
    files,
    summary: {
      filesScanned: files.length,
      filesPassed: files.filter((f) => f.errors === 0).length,
      filesFailed: files.filter((f) => f.errors > 0).length,
      totalErrors,
      totalWarnings,
      totalFindings: totalErrors + totalWarnings,
      avgScore,
      worstScore,
    },
  };
}

// ---------------------------------------------------------------------------
// Reporting
// ---------------------------------------------------------------------------

const SEVERITY_ORDER = ['error', 'warning'];

function formatFileReport(result) {
  const lines = [];
  const namePart = result.name ? ` (${result.name})` : '';
  lines.push(
    `  ${result.path}${namePart}  ·  Verdict: ${result.verdict.label}   Score: ${result.score}/100`,
  );
  if (result.findings.length === 0) {
    lines.push('    No problems found.');
    return lines.join('\n');
  }
  for (const sev of SEVERITY_ORDER) {
    for (const f of result.findings.filter((x) => x.severity === sev)) {
      const where = f.line ? `line ${f.line}` : 'file';
      lines.push(`    [${sev}][${f.rule}] ${f.title}`);
      lines.push(`      ${where}: ${f.evidence}`);
      lines.push(`      tip: ${f.tip}`);
    }
  }
  return lines.join('\n');
}

function formatReport(report) {
  const lines = [];
  lines.push('skill-lint report');
  lines.push('----------------------------------------');
  for (const r of report.files) {
    lines.push(formatFileReport(r));
    lines.push('');
  }
  const s = report.summary;
  if (s.filesScanned > 1) {
    lines.push(
      `Summary: ${s.filesScanned} file(s) · ${s.filesPassed} passed · ${s.filesFailed} failed · ` +
      `${s.totalErrors} error(s), ${s.totalWarnings} warning(s) · Avg score: ${s.avgScore}/100 · Worst: ${s.worstScore}/100`,
    );
  } else if (s.filesScanned === 1) {
    const r = report.files[0];
    lines.push(`Summary: 1 file · ${r.errors} error(s), ${r.warnings} warning(s) · Score: ${r.score}/100 · ${r.verdict.label}`);
  }
  return lines.join('\n');
}

function formatRules() {
  const lines = ['skill-lint rules', '----------------------------------------'];
  for (const r of RULES) {
    lines.push(`[${r.id}] (${r.severity}, -${SEVERITY_POINTS[r.severity]} pts) ${r.title}`);
    lines.push(`       ${r.tip}`);
  }
  lines.push('');
  lines.push(`${RULES.length} rules. Scoring: start at 100, deduct per finding (per-rule caps apply).`);
  lines.push('Verdicts: ✅ PASS (no errors, no warnings) · ⚠️ PASS (warnings) (warnings only) · ❌ FAIL (any error).');
  lines.push('Exit code: 0 when no file has errors, 1 when any error exists, 2 on usage error.');
  return lines.join('\n');
}

module.exports = {
  RULES,
  VERDICTS,
  verdictFor,
  lintText,
  lintFile,
  collectSkillFiles,
  lintFiles,
  formatFileReport,
  formatReport,
  formatRules,
};
