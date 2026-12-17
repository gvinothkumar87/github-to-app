import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function load(file, dependencies = {}) {
  const source = readFileSync(new URL('../src/' + file + '.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const exports = {};
  new Function('exports', 'require', outputText)(exports, key => dependencies[key]);
  return exports;
}

function generator(kind, settings, numbers, error = null) {
  const supabase = {
    from(table) {
      assert.ok(['company_settings', kind + '_note_numbers'].includes(table));
      return {
        select() { return this; },
        eq() { return this; },
        single() { return { data: settings, error: null }; },
        ilike() { return this; },
        order(key) { assert.equal(key, 'note_no'); return this; },
        range(start, end) {
          return { data: numbers.slice(start, end + 1).map(note_no => ({ note_no })), error };
        },
      };
    },
  };
  const { loadNoteNumber } = load('hooks/useNoteNumber', {
    '@/integrations/supabase/client': { supabase },
    '@/lib/exports/reportPages': load('lib/exports/reportPages'),
    '@/utils/financialYear': load('utils/financialYear'),
  });
  return () => loadNoteNumber(kind, 'TEST', new Date(2026, 11, 17));
}

for (const kind of ['debit', 'credit']) {
  test(kind + ' advances plain numbers after save and ignores other series', async () => {
    const numbers = ['1', '002', 'FY009', '2026-27-900', null];
    const next = generator(kind, {}, numbers);
    assert.equal(await next(), '3');
    numbers.push('3');
    assert.equal(await next(), '4');
  });

  test(kind + ' reads beyond the first page of reserved numbers', async () => {
    const numbers = Array.from({ length: 1001 }, (_, i) => String(i + 1));
    assert.equal(await generator(kind, {}, numbers)(), '1002');
  });

  test(kind + ' respects start, prefix, padding and financial year', async () => {
    const settings = {
      ['start_' + kind + '_note_no']: 10,
      [kind + '_note_prefix']: 'A',
      [kind + '_note_digits']: 4,
    };
    const next = generator(kind, settings, ['A002', 'A2026-27-099', 'A-2025-26-200', 'A-2026-27-010']);
    assert.equal(await next(), 'A0010');
    settings[kind + '_note_financial_year_in_serial'] = true;
    assert.equal(await next(), 'A-2026-27-0011');
  });

  test(kind + ' does not restart at one when history fails', async () => {
    await assert.rejects(generator(kind, {}, [], new Error('history unavailable')), /history unavailable/);
  });
}
