import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initialTheme} from '../src/themePreference.js';
import postcss from 'postcss';

test('light is the default and a saved theme is respected', async () => {
  const previous = globalThis.localStorage;
  try {
    globalThis.localStorage = {getItem: () => null};
    assert.equal(initialTheme(), 'light');
    globalThis.localStorage = {getItem: () => 'dark'};
    assert.equal(initialTheme(), 'dark');
    globalThis.localStorage = {getItem: () => 'unexpected'};
    assert.equal(initialTheme(), 'light');
    globalThis.localStorage = {getItem: () => { throw Error('unavailable'); }};
    assert.equal(initialTheme(), 'light');
  } finally { globalThis.localStorage = previous; }
});

test('light primary controls and category icons override lazy-loaded dark styles', async () => {
  const css = postcss.parse(await readFile(new URL('../src/theme-light.css', import.meta.url), 'utf8'));
  const declarations = selector => css.nodes.filter(n => n.type === 'rule' && n.selector === selector).flatMap(n => n.nodes);
  const primary = declarations('html[data-theme=light] .button.primary');
  assert.ok(primary.some(d => d.prop === 'background' && d.value === '#087f91'));
  assert.ok(primary.some(d => d.prop === 'color' && d.value === '#fff'));
  const categoryIcon = declarations('html[data-theme=light] .ex-section-icon.ex-section-icon-illustrated');
  assert.ok(categoryIcon.some(d => d.prop === 'background' && d.value === 'transparent'));
  assert.ok(categoryIcon.some(d => d.prop === 'border' && d.value === '0'));
});
