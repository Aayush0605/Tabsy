import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

test('app starts and renders', () => {
  const nodes = {};
  const node = () => ({ innerHTML: '', querySelectorAll: () => [], classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, addEventListener() {}, setAttribute() {} });
  const document = { body: node(), querySelector: s => (nodes[s] ??= node()), querySelectorAll: () => [], getElementById: () => null };
  const noop = () => {};
  vm.runInNewContext(readFileSync('site/schema.js', 'utf8') + readFileSync('site/app.js', 'utf8'), {
    document, window: { addEventListener: noop }, location: { search: '' }, navigator: {},
    localStorage: { getItem: () => null, setItem: noop }, URLSearchParams, setTimeout: noop, setInterval: noop, console
  });
  assert.match(nodes['#pageContent'].innerHTML, /Start with a group/);
});
