'use strict';
/**
 * rules — the SK-01…SK-14 checks for SKILL.md files.
 *
 * Each rule: { id, severity: 'error' | 'warning', title, tip, check(ctx) }.
 * check returns an array of hits { line, evidence } (line is 1-based in the
 * whole file, or null when not line-specific). ctx is built by index.js:
 *   { filePath, dir, dirName, text, sizeBytes, split, fm }
 * where split = splitFrontmatter(text) and fm = parseFrontmatter(split.raw).
 *
 * Errors fail the lint (exit 1). Warnings only lower the score.
 * The checks are deliberately conservative: when a reference might be a
 * placeholder, an absolute path or an environment path, it is not flagged.
 */

const fs = require('node:fs');
const path = require('node:path');

const NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const DESC_MIN = 40;
const DESC_MAX = 1024;
const NAME_MAX = 64;
const SIZE_WARN_BYTES = 100 * 1024;

const PATH_EXTS = new Set([
  '.md', '.markdown', '.txt', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx',
  '.py', '.sh', '.bash', '.json', '.yaml', '.yml', '.toml', '.html', '.css',
  '.xml', '.csv', '.sql',
]);

function bodyLines(ctx) {
  return ctx.split.body.split('\n').map((text, idx) => ({
    text,
    line: ctx.split.bodyStartLine + idx,
  }));
}

function existsRel(ctx, rel) {
  try {
    return fs.existsSync(path.resolve(ctx.dir, rel));
  } catch {
    return false;
  }
}

/** Clean a link target: drop fragment/query, decode %XX. Returns null to skip. */
function cleanTarget(raw) {
  let t = raw.trim();
  if (!t) return null;
  if (/^(https?:|mailto:|tel:|data:|#)/i.test(t)) return null;
  if (t.includes('://')) return null; // any other scheme: sandbox://, file://, …
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(t)) return null; // scheme-like placeholder, e.g. place:<id>
  if (t === '...' || t === '…') return null; // ellipsis placeholder in examples
  if (t.startsWith('/') || t.startsWith('~')) return null; // absolute / home paths are environment-specific
  t = t.split('#')[0].split('?')[0];
  if (!t) return null;
  try { t = decodeURIComponent(t); } catch { /* keep raw */ }
  return t;
}

const RULES = [
  {
    id: 'SK-01',
    severity: 'error',
    title: 'Frontmatter block is present',
    tip: 'Start the file with a --- delimited YAML frontmatter block holding at least name and description.',
    check(ctx) {
      if (!ctx.split.present) {
        return [{ line: 1, evidence: 'file does not start with a --- frontmatter block' }];
      }
      if (ctx.split.unclosed) {
        return [{ line: 1, evidence: 'frontmatter block opens with --- but is never closed' }];
      }
      return [];
    },
  },
  {
    id: 'SK-02',
    severity: 'error',
    title: 'Frontmatter parses as YAML',
    tip: 'Keep the frontmatter to simple key: value lines (the parser accepts quoted strings, block scalars, nested maps and lists).',
    check(ctx) {
      if (!ctx.split.present || ctx.split.unclosed) return []; // SK-01 covers it
      if (ctx.fm.error) {
        return [{ line: null, evidence: ctx.fm.error }];
      }
      return [];
    },
  },
  {
    id: 'SK-03',
    severity: 'error',
    title: 'name is present in frontmatter',
    tip: 'Add a name: field — agents identify and route to the skill by it.',
    check(ctx) {
      const name = ctx.fm.data.name;
      if (typeof name !== 'string' || name.trim() === '') {
        return [{ line: null, evidence: 'no (or empty) name field in frontmatter' }];
      }
      return [];
    },
  },
  {
    id: 'SK-04',
    severity: 'error',
    title: 'name is lowercase-hyphen format',
    tip: 'Use only lowercase letters, digits and single hyphens, e.g. name: my-skill-name (max 64 chars).',
    check(ctx) {
      const name = ctx.fm.data.name;
      if (typeof name !== 'string' || name.trim() === '') return []; // SK-03 covers it
      if (!NAME_RE.test(name) || name.length > NAME_MAX) {
        return [{ line: null, evidence: `name "${name}" is not lowercase-hyphen format` }];
      }
      return [];
    },
  },
  {
    id: 'SK-05',
    severity: 'error',
    title: 'name matches the containing directory',
    tip: 'Rename either the directory or the name field so they are identical — loaders resolve skills by directory.',
    check(ctx) {
      const name = ctx.fm.data.name;
      if (typeof name !== 'string' || name.trim() === '') return [];
      if (name !== ctx.dirName) {
        return [{ line: null, evidence: `name "${name}" ≠ directory "${ctx.dirName}"` }];
      }
      return [];
    },
  },
  {
    id: 'SK-06',
    severity: 'error',
    title: 'description is present in frontmatter',
    tip: 'Add a description: field saying what the skill does and when to use it — that is what the agent matches on.',
    check(ctx) {
      const d = ctx.fm.data.description;
      if (typeof d !== 'string' || d.trim() === '') {
        return [{ line: null, evidence: 'no (or empty) description field in frontmatter' }];
      }
      return [];
    },
  },
  {
    id: 'SK-07',
    severity: 'error',
    title: `description length is ${DESC_MIN}–${DESC_MAX} chars`,
    tip: 'Too short and the agent cannot tell when to use the skill; too long and it crowds out other skills in the index.',
    check(ctx) {
      const d = ctx.fm.data.description;
      if (typeof d !== 'string' || d.trim() === '') return []; // SK-06 covers it
      const len = d.trim().length;
      if (len < DESC_MIN) {
        return [{ line: null, evidence: `description is ${len} chars (minimum ${DESC_MIN})` }];
      }
      return [];
    },
  },
  {
    id: 'SK-08',
    severity: 'warning',
    title: `description is at most ${DESC_MAX} chars`,
    tip: 'Trim the description to the essentials: what it does, when to use it, key limits.',
    check(ctx) {
      const d = ctx.fm.data.description;
      if (typeof d !== 'string' || d.trim() === '') return [];
      const len = d.trim().length;
      if (len > DESC_MAX) {
        return [{ line: null, evidence: `description is ${len} chars (maximum ${DESC_MAX})` }];
      }
      return [];
    },
  },
  {
    id: 'SK-09',
    severity: 'error',
    title: 'Body is non-empty and has a heading',
    tip: 'Give the body at least one # heading and real instructions — the body is what the agent follows.',
    check(ctx) {
      const body = ctx.split.body;
      if (body.trim() === '') {
        return [{ line: null, evidence: 'body after the frontmatter is empty' }];
      }
      if (!/^#{1,6}[ \t]+\S/m.test(body)) {
        return [{ line: null, evidence: 'body has no Markdown heading (# …)' }];
      }
      return [];
    },
  },
  {
    id: 'SK-10',
    severity: 'error',
    title: 'Relative links in the body resolve to existing files',
    tip: 'Fix the link target or create the referenced file — a dead link sends the agent to a missing page.',
    check(ctx) {
      const hits = [];
      const linkRe = /!?\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;
      for (const { text, line } of bodyLines(ctx)) {
        let m;
        linkRe.lastIndex = 0;
        while ((m = linkRe.exec(text)) !== null) {
          const target = cleanTarget(m[1]);
          if (!target) continue;
          if (!existsRel(ctx, target)) {
            hits.push({ line, evidence: `link target not found: ${target}` });
          }
        }
      }
      return hits;
    },
  },
  {
    id: 'SK-11',
    severity: 'warning',
    title: 'Backtick file paths in the body exist',
    tip: 'A path in `backticks` reads as a promise the file exists — fix the path or create the file.',
    check(ctx) {
      const hits = [];
      const tickRe = /`([^`\n]+)`/g;
      for (const { text, line } of bodyLines(ctx)) {
        let m;
        tickRe.lastIndex = 0;
        while ((m = tickRe.exec(text)) !== null) {
          const token = m[1].trim();
          // Conservative: only clear relative paths — must contain a slash,
          // end in a known file extension, and carry no shell/glob/URL baggage.
          if (!token.includes('/')) continue;
          if (/[\s*?<>|\\$~]/.test(token) || token.includes('://')) continue;
          if (token.startsWith('/') || token.startsWith('./../') || token.includes('node_modules')) continue;
          const ext = path.extname(token).toLowerCase();
          if (!PATH_EXTS.has(ext)) continue;
          const rel = token.replace(/^\.\//, '');
          if (!existsRel(ctx, rel)) {
            hits.push({ line, evidence: `referenced path not found: ${token}` });
          }
        }
      }
      return hits;
    },
  },
  {
    id: 'SK-12',
    severity: 'warning',
    title: 'No leftover TODO / FIXME / placeholder markers',
    tip: 'Resolve or delete draft markers before publishing — agents may follow them as instructions.',
    check(ctx) {
      const hits = [];
      // Uppercase-only for TODO/FIXME/XXX: the conventional marker form.
      // (Case-insensitive would false-positive on tool names like `todo.write`.)
      const markerRe = /\b(TODO|FIXME|XXX)\b/;
      const loremRe = /lorem ipsum/i;
      for (const { text, line } of bodyLines(ctx)) {
        const m = text.match(markerRe) || text.match(loremRe);
        if (m) {
          hits.push({ line, evidence: `marker "${m[0]}" in: ${text.trim().slice(0, 60)}` });
        }
      }
      return hits;
    },
  },
  {
    id: 'SK-13',
    severity: 'warning',
    title: 'File size is reasonable',
    tip: 'The whole SKILL.md is loaded into context when the skill triggers — split long material into references/ files.',
    check(ctx) {
      if (ctx.sizeBytes > SIZE_WARN_BYTES) {
        return [{ line: null, evidence: `file is ${Math.round(ctx.sizeBytes / 1024)} KB (warning above ${SIZE_WARN_BYTES / 1024} KB)` }];
      }
      return [];
    },
  },
  {
    id: 'SK-14',
    severity: 'error',
    title: 'Scripts referenced in the body exist under scripts/',
    tip: 'Create the referenced script under scripts/ or fix the reference — the agent will try to run it.',
    check(ctx) {
      const scriptsDir = path.join(ctx.dir, 'scripts');
      let isDir = false;
      try { isDir = fs.statSync(scriptsDir).isDirectory(); } catch { isDir = false; }
      if (!isDir) return [];
      const hits = [];
      const seen = new Set();
      const scriptRe = /scripts\/[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*/g;
      for (const { text, line } of bodyLines(ctx)) {
        let m;
        scriptRe.lastIndex = 0;
        while ((m = scriptRe.exec(text)) !== null) {
          const rel = m[0].replace(/[.,;:]+$/, '');
          if (seen.has(rel)) continue;
          seen.add(rel);
          if (!existsRel(ctx, rel)) {
            hits.push({ line, evidence: `referenced script not found: ${rel}` });
          }
        }
      }
      return hits;
    },
  },
];

const SEVERITY_POINTS = { error: 10, warning: 3 };
const MAX_FINDINGS_PER_RULE = 5;

module.exports = { RULES, SEVERITY_POINTS, MAX_FINDINGS_PER_RULE, NAME_RE, DESC_MIN, DESC_MAX };
