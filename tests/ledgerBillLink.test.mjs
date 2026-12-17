import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server.js';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const source = readFileSync(new URL('../src/components/LedgerBillLink.tsx', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
});
const exports = {};
new Function('exports', 'require', outputText)(exports, path => {
  if (path === '@/contexts/LanguageContext') return { useLanguage: () => ({ language: 'english' }) };
  if (path === './ui/button') return { Button: ({ children }) => children };
  return require(path);
});

function render(type, print, party = {}) {
  const entry = { id: 'row-123', transaction_type: type, description: 'Details', ...party };
  return renderToStaticMarkup(createElement(StaticRouter, { location: '/' },
    createElement(exports.LedgerBillLink, { entry, print })));
}

test('ledger details and Print link to the same new-tab preview for each document', () => {
  for (const type of ['sale', 'purchase', 'credit_note', 'debit_note']) {
    const ledger = type === 'purchase' ? 'supplier' : 'customer';
    for (const print of [false, true]) {
      const html = render(type, print);
      assert.ok(html.includes(`href="/ledger-bill/${ledger}/row-123"`));
      assert.match(html, /target="_blank"/);
      assert.match(html, /rel="noopener noreferrer"/);
      assert.ok(html.includes(print ? 'Print' : 'Details'));
    }
  }
});

test('both supplier ledgers route debit and credit notes to the supplier preview', () => {
  for (const party of [{ supplier_id: 's' }, { source: 'Supplier' }]) {
    for (const type of ['debit_note', 'credit_note']) {
      for (const print of [true, false]) {
        assert.ok(render(type, print, party).includes('href="/ledger-bill/supplier/row-123"'));
      }
    }
  }
});

test('receipt and payment rows stay plain text', () => {
  for (const type of ['receipt', 'payment']) {
    assert.equal(render(type, false), 'Details');
    assert.equal(render(type, true), '—');
  }
});
