import test from 'node:test';
import assert from 'node:assert/strict';
import { THEME_KEY, applyTheme, saveTheme, savedTheme, startingTheme } from '../src/theme.js';

const memoryStorage = (values = {}) => ({
  getItem: (key) => values[key] ?? null,
  setItem: (key, value) => { values[key] = value; },
});
const media = (dark) => () => ({ matches: dark });

test('the starting theme follows the device until someone chooses', () => {
  assert.equal(startingTheme(memoryStorage(), media(true)), 'dark');
  assert.equal(startingTheme(memoryStorage(), media(false)), 'light');
  assert.equal(startingTheme(memoryStorage({ [THEME_KEY]: 'light' }), media(true)), 'light');
  assert.equal(startingTheme(memoryStorage({ [THEME_KEY]: 'nonsense' }), media(true)), 'dark');
});

test('a choice is remembered, and blocked storage does not break the page', () => {
  const storage = memoryStorage();
  saveTheme('dark', storage);
  assert.equal(savedTheme(storage), 'dark');
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.equal(savedTheme(blocked), null);
  assert.doesNotThrow(() => saveTheme('dark', blocked));
});

test('applying a theme sets the page attribute and the browser bar color', () => {
  const meta = { content: '', setAttribute(name, value) { this[name] = value; } };
  const doc = { documentElement: { dataset: {} }, querySelector: () => meta };
  applyTheme('dark', doc);
  assert.equal(doc.documentElement.dataset.theme, 'dark');
  assert.equal(meta.content, '#16201b');
});
