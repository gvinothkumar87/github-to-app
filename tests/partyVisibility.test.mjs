import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const require = createRequire(import.meta.url);
function load(path, mocks = {}) {
  const source = readFileSync(new URL('../src/' + path, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const exports = {};
  new Function('exports', 'require', outputText)(exports, key => mocks[key] ?? require(key));
  return exports;
}

function picker(role, allowDisabled, language = 'english') {
  let checked, toggle;
  const jsx = require('react/jsx-runtime');
  const { PartySelect, PartyOption, usePartyVisibility } = load('components/PartySelect.tsx', {
    react: {
      ...require('react'),
      useState(initial) { return [checked ?? initial, next => { checked = next; }]; },
    },
    'react/jsx-runtime': {
      ...jsx,
      jsx(type, props, key) {
        if (type === 'input') toggle = props.onChange;
        return jsx.jsx(type, props, key);
      },
    },
    '@/contexts/LanguageContext': { useLanguage: () => ({ language }) },
    '@/utils/partyStatus': load('utils/partyStatus.ts'),
    './ui/select': { Select: ({ children }) => children, SelectItem: 'button' },
  });
  return {
    render: editingParty => renderToStaticMarkup(h(PartySelect, { role, allowDisabled, editingParty },
      [true, 1, false, 0].map((is_active, i) =>
        h(PartyOption, { key: i, value: String(i), party: { is_active } }, 'Party ' + i)))),
    check: value => toggle({ target: { checked: value } }),
    list: () => {
      const visibility = usePartyVisibility(role);
      renderToStaticMarkup(visibility.checkbox);
      return visibility;
    },
  };
}

for (const role of ['customer', 'supplier']) {
  test(role + ' edit starts checked for an already disabled account', () => {
    const form = picker(role, false);
    const html = form.render({ is_active: false });
    assert.match(html, /type="checkbox"[^>]*checked/);
    assert.match(html, /Party 2 \(Disabled\)/);
    form.check(false);
    assert.doesNotMatch(form.render({ is_active: false }), /Party 2/);
  });
  test(role + ' history includes disabled accounts only when checked', () => {
    const view = picker(role, true);
    const initial = view.render();
    assert.ok(initial.includes('Show disabled ' + role + 's'));
    assert.match(initial, /Party 0.*Party 1/);
    assert.doesNotMatch(initial, /Party [23]/);
    view.check(true);
    const shown = view.render();
    assert.match(shown, /Party 2 \(Disabled\).*Party 3 \(Disabled\)/);
    assert.doesNotMatch(shown, /<button[^>]*disabled/);
    view.check(false);
    assert.equal(view.render(), initial);
  });
  test(role + ' transaction picker shows disabled names without enabling them', () => {
    const form = picker(role, false, 'tamil');
    assert.match(form.render(), /முடக்கப்பட்ட/);
    form.check(true);
    const shown = form.render();
    assert.equal(shown.match(/<button[^>]*disabled/g)?.length, 2);
    assert.match(shown, /Party 2 \(முடக்கப்பட்டது\)/);
  });
}

test('bill visibility is independent by role and preserves missing historical details', () => {
  const customers = picker('customer', true);
  const suppliers = picker('supplier', true);
  const rows = [{ is_active: true }, { is_active: 0 }, { is_active: false }, null];
  assert.deepEqual(rows.filter(customers.list().includes), [rows[0], null]);
  assert.deepEqual(rows.filter(suppliers.list().includes), [rows[0], null]);
  suppliers.check(true);
  assert.deepEqual(rows.filter(suppliers.list().includes), rows);
  assert.equal(suppliers.list().suffix(rows[1]), ' (Disabled)');
  assert.equal(customers.list().includes(rows[2]), false);
  customers.check(true);
  suppliers.check(false);
  assert.deepEqual(rows.filter(customers.list().includes), rows);
  assert.equal(suppliers.list().includes(rows[2]), false);
});
