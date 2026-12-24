import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function load(name, dependencies = {}) {
  const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  new Function('exports', 'require', outputText)(exports, key => dependencies[key]);
  return exports;
}

const validation = load('utils/billValidation', { './financialYear': load('utils/financialYear') });
const place = 'CHETPET SAKTHI';
const bill = (bill_serial_no, loading_place = 'OTHER', sale_date = '2026-08-29') =>
  ({ bill_serial_no, loading_place, sale_date });
const valid = (row, serial = '24') =>
  validation.validateBillSequence(serial, '2026-12-24', [row], false, place).isValid;
const next = (...rows) => validation.nextSalesSerial(rows, place, '', 24, 2);

test('other location 090 does not advance or block bill 24', () => {
  assert.equal(next(bill('090')), '24');
  assert.equal(valid(bill('090')), true);
  assert.equal(next(bill('24', place), bill('090')), '25');
});

test('same location and unknown locations retain chronological checks', () => {
  assert.equal(valid(bill('090', ' chetpet sakthi ')), false);
  assert.equal(next(bill('090', place)), '91');
  assert.equal(valid(bill('090', null)), false);
  assert.equal(valid(bill('23', place, '2026-12-25')), false);
  assert.equal(valid(bill('090', place, '2026-03-20')), true);
});

test('reserve printed numbers and keep explicit prefix series shared', () => {
  assert.equal(valid(bill('24')), false);
  assert.equal(next(bill('24'), bill('25'), bill('090')), '26');
  assert.equal(valid(bill('024', place)), false);
  assert.equal(valid(bill('AB-090'), 'AB-024'), false);
  assert.equal(validation.nextSalesSerial([bill('AB-090')], place, 'AB', 1, 3), 'AB-091');
});

test('generation checks later pages and reserves cancelled sales', async () => {
  const rows = {
    sales: [...Array(500).fill(bill('090')), bill('26', place)],
    cancelled_bills: [bill('28', place), bill('29')],
  };
  const supabase = { from(table) {
    return {
      select() { return this; }, eq() { return this; }, order() { return this; },
      range(from, to) { return { data: rows[table].slice(from, to + 1), error: null }; },
    };
  } };
  const service = load('services/salesSeries', {
    '@/integrations/supabase/client': { supabase },
    '@/lib/exports/reportPages': load('lib/exports/reportPages'),
    '@/utils/billValidation': validation,
  });
  assert.equal((await service.salesForValidation('24')).length, 501);
  assert.equal(await service.generateSalesSerial(place, '', 24, 2), '30');
});
