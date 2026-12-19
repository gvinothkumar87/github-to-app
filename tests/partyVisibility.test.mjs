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
  const { PartySelect, PartyOption } = load('components/PartySelect.tsx', {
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
    render: () => renderToStaticMarkup(h(PartySelect, { role, allowDisabled },
      [true, 1, false, 0].map((is_active, i) =>
        h(PartyOption, { key: i, value: String(i), party: { is_active } }, 'Party ' + i)))),
    check: value => toggle({ target: { checked: value } }),
  };
}

for (const role of ['customer', 'supplier']) {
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
