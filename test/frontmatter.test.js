'use strict';
/**
 * Unit tests for the frontmatter splitter and the YAML-subset parser.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { splitFrontmatter, parseFrontmatter } = require('../src/frontmatter');

test('split: no frontmatter returns the whole text as body', () => {
  const s = splitFrontmatter('# Title\n\nbody\n');
  assert.equal(s.present, false);
  assert.equal(s.body, '# Title\n\nbody\n');
  assert.equal(s.bodyStartLine, 1);
});

test('split: frontmatter and body are separated, body line numbers are absolute', () => {
  const s = splitFrontmatter('---\nname: x\n---\n# Title\n');
  assert.equal(s.present, true);
  assert.equal(s.raw, 'name: x');
  assert.equal(s.body, '# Title\n');
  assert.equal(s.bodyStartLine, 4);
});

test('split: unclosed frontmatter is flagged', () => {
  const s = splitFrontmatter('---\nname: x\n# never closed\n');
  assert.equal(s.present, true);
  assert.equal(s.unclosed, true);
});

test('parse: plain scalars, comments and blank lines', () => {
  const { data, error } = parseFrontmatter('# a comment\nname: my-skill\n\ndescription: Does a thing.');
  assert.equal(error, null);
  assert.equal(data.name, 'my-skill');
  assert.equal(data.description, 'Does a thing.');
});

test('parse: quoted scalars keep inner punctuation', () => {
  const { data, error } = parseFrontmatter('name: "quoted: name"\ndescription: \'it\'\'s fine\'');
  assert.equal(error, null);
  assert.equal(data.name, 'quoted: name');
  assert.equal(data.description, "it's fine");
});

test('parse: nested map and list values', () => {
  const raw = [
    'name: x',
    'metadata:',
    '  author: someone',
    '  homepage: https://example.com',
    'tags:',
    '  - alpha',
    '  - beta',
  ].join('\n');
  const { data, error } = parseFrontmatter(raw);
  assert.equal(error, null);
  assert.deepEqual(data.metadata, { author: 'someone', homepage: 'https://example.com' });
  assert.deepEqual(data.tags, ['alpha', 'beta']);
});

test('parse: block scalars (literal and folded)', () => {
  const lit = parseFrontmatter('description: |\n  line one\n  line two');
  assert.equal(lit.error, null);
  assert.equal(lit.data.description, 'line one\nline two\n');
  const fold = parseFrontmatter('description: >-\n  line one\n  line two');
  assert.equal(fold.error, null);
  assert.equal(fold.data.description, 'line one line two');
});

test('parse: folded continuation of a long plain scalar', () => {
  const { data, error } = parseFrontmatter('description: a long value that\n  continues on the next line');
  assert.equal(error, null);
  assert.equal(data.description, 'a long value that continues on the next line');
});

test('parse: garbage line is a parse error, not a guess', () => {
  const { error } = parseFrontmatter('name: x\nthis is not yaml at all');
  assert.ok(error && /line 2/.test(error), `expected a line-2 parse error, got: ${error}`);
});

test('parse: unclosed quote is a parse error', () => {
  const { error } = parseFrontmatter('name: "oops');
  assert.ok(error && /unclosed/.test(error));
});

test('parse: tab indentation is a parse error', () => {
  const { error } = parseFrontmatter('name: x\n\tdescription: y');
  assert.ok(error && /tab/.test(error));
});
