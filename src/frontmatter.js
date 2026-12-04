'use strict';
/**
 * frontmatter — split a SKILL.md into its YAML frontmatter block and body,
 * and parse the frontmatter with a small, dependency-free YAML subset.
 *
 * Supported subset (enough for real-world SKILL.md files):
 *   key: value                plain scalars
 *   key: "quoted" / 'quoted'  quoted scalars (basic escapes in double quotes)
 *   key: | / key: >           block scalars (literal / folded, with - / + chomping)
 *   key:                      nested map of indented `sub: value` lines
 *     sub: value
 *   key:                      list of indented `- item` lines
 *     - item
 *   key: a very long value    folded continuation lines (indented, not key-like)
 *     continued here
 *   # comments and blank lines are ignored
 *
 * Anything outside this subset is reported as a parse error instead of
 * being silently misread — a linter should say "I can't parse this",
 * not guess.
 */

/**
 * Split raw file text into frontmatter source + body.
 * Returns { present, raw, body, bodyStartLine, unclosed }.
 * bodyStartLine is the 1-based line number of the first body line.
 */
function splitFrontmatter(text) {
  const normalized = text.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  if (lines[0] !== '---' && lines[0] !== '---\r') {
    return { present: false, raw: null, body: normalized, bodyStartLine: 1, unclosed: false };
  }
  for (let i = 1; i < lines.length; i++) {
    if (lines[i] === '---' || lines[i] === '...') {
      return {
        present: true,
        raw: lines.slice(1, i).join('\n'),
        body: lines.slice(i + 1).join('\n'),
        bodyStartLine: i + 2,
        unclosed: false,
      };
    }
  }
  // Opening --- with no closing fence.
  return { present: true, raw: lines.slice(1).join('\n'), body: '', bodyStartLine: lines.length + 1, unclosed: true };
}

const KEY_LINE = /^([A-Za-z0-9_-]+):(?:[ \t]+(.*))?$/;

function unquote(value) {
  const v = value.trim();
  if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) {
    return v.slice(1, -1).replace(/\\(["\\nrt])/g, (_m, c) => ({ '"': '"', '\\': '\\', n: '\n', r: '\r', t: '\t' })[c]);
  }
  if (v.length >= 2 && v.startsWith("'") && v.endsWith("'")) {
    return v.slice(1, -1).replace(/''/g, "'");
  }
  return v;
}

function looksUnclosedQuoted(v) {
  const t = v.trim();
  return (t.startsWith('"') && !(t.length >= 2 && t.endsWith('"'))) ||
    (t.startsWith("'") && !(t.length >= 2 && t.endsWith("'")));
}

/**
 * Parse frontmatter source. Returns { data, error } — error is a string
 * describing the first problem (with its line number within the block),
 * or null. On error, data holds whatever was parsed before the failure.
 */
function parseFrontmatter(raw) {
  const data = {};
  if (raw == null) return { data, error: null };
  const lines = raw.split('\n');
  let i = 0;

  const fail = (lineNo, msg) => ({ data, error: `frontmatter line ${lineNo}: ${msg}` });

  while (i < lines.length) {
    const line = lines[i];
    const lineNo = i + 1;
    if (line.trim() === '' || line.trimStart().startsWith('#')) { i += 1; continue; }
    if (/^\t/.test(line) || /^ +\t/.test(line)) {
      return fail(lineNo, 'tab indentation is not valid YAML');
    }
    if (/^\s/.test(line)) {
      return fail(lineNo, `unexpected indentation: "${line.trim().slice(0, 40)}"`);
    }
    const m = line.match(KEY_LINE);
    if (!m) {
      return fail(lineNo, `cannot parse "${line.slice(0, 40)}" (expected "key: value")`);
    }
    const key = m[1];
    const inline = (m[2] ?? '').trim();

    // Block scalar: | or > with optional chomping indicator.
    if (/^[|>][+-]?$/.test(inline)) {
      const folded = inline.startsWith('>');
      const strip = inline.endsWith('-');
      const buf = [];
      i += 1;
      while (i < lines.length && (lines[i].trim() === '' || /^\s/.test(lines[i]))) {
        buf.push(lines[i].replace(/^\s+/, ''));
        i += 1;
      }
      while (buf.length && buf[buf.length - 1] === '') buf.pop();
      let val = folded ? buf.join(' ') : buf.join('\n');
      if (!strip) val += '\n';
      data[key] = val;
      continue;
    }

    if (inline !== '') {
      if (looksUnclosedQuoted(inline)) {
        return fail(lineNo, `unclosed quoted value for "${key}"`);
      }
      data[key] = unquote(inline);
      i += 1;
      // Folded continuation: indented lines that are not `sub: value` or `- item`.
      while (i < lines.length && /^\s+\S/.test(lines[i]) && !/^\s+(?:[A-Za-z0-9_-]+:|-(\s|$))/.test(lines[i])) {
        data[key] += ' ' + lines[i].trim();
        i += 1;
      }
      continue;
    }

    // Empty value: nested map, list, or plain empty.
    const nested = {};
    const list = [];
    let sawNested = false;
    let sawList = false;
    i += 1;
    while (i < lines.length) {
      const sub = lines[i];
      if (sub.trim() === '' || sub.trimStart().startsWith('#')) { i += 1; continue; }
      if (!/^\s/.test(sub)) break;
      const trimmed = sub.trim();
      const lm = trimmed.match(/^-\s+(.*)$/);
      if (lm) {
        sawList = true;
        list.push(unquote(lm[1].trim()));
        i += 1;
        continue;
      }
      const nm = trimmed.match(KEY_LINE);
      if (nm) {
        sawNested = true;
        const subVal = (nm[2] ?? '').trim();
        if (looksUnclosedQuoted(subVal)) {
          return fail(i + 1, `unclosed quoted value for "${key}.${nm[1]}"`);
        }
        nested[nm[1]] = unquote(subVal);
        i += 1;
        continue;
      }
      break;
    }
    if (sawList) data[key] = list;
    else if (sawNested) data[key] = nested;
    else data[key] = '';
  }
  return { data, error: null };
}

module.exports = { splitFrontmatter, parseFrontmatter };
