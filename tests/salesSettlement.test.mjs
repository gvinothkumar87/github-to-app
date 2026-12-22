import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source = readFileSync(new URL('../src/lib/settlement.ts', import.meta.url), 'utf8');
const { calculate, taxPeriod, paise, statementLines, statementPaise } = await import(
  'data:text/javascript;base64,' +
    Buffer.from(
      ts.transpileModule(source, {
        compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext },
      }).outputText
    ).toString('base64')
);
test('Printed amounts accept Indian or international commas and reject malformed amounts', () => {
  assert.equal(statementPaise('Rs. 1,287,856'), 128785600);
  assert.equal(statementPaise('₹12,87,856.00'), 128785600);
  assert.equal(statementPaise('0'), 0);
  for (const bad of ['', '1,23', '1.234', '-500', '1e3']) assert.equal(statementPaise(bad), null);
});
test('Direct entry separates unloading once and reconciles all five printed debit notes', () => {
  for (const [gross, before, unloading, tds, quality, note, payable] of [
    [149696820,'15,027.48','2,964','1481.19',1206348,1577886,'14,79,708'],
    [140049000,'2,861.82','2,871','1397.49',-918,300492,'13,96,088'],
    [130243113,'12,653.12','2,611.00','1289.15',1004212,1328578,'12,87,856'],
    [119494830,'13,600.50','2,371','1180.67',1122950,1428052,'11,79,487'],
    [117070590,'23,475.54','2,323','1146.06',2115254,2464932,'11,44,911'],
  ]) {
    const lines = statementLines(statementPaise(before), statementPaise(unloading));
    assert.equal(lines[0].amount, quality);
    const v = calculate(gross, 5, 'CGST + SGST', lines, statementPaise(tds), true);
    assert.equal(v.note, note);
    assert.equal(v.after, 0);
    assert.equal(v.net, statementPaise(payable));
  }
});
test('Five statements reconcile in paise including a price increase', () => {
  for (const [gross, difference, charge, note, tds, net] of [
    [149696820, 1206348, 296400, 1577886, 148119, 147970800],
    [140049000, -918, 287100, 300492, 139749, 139608800],
    [130243114, 1004212, 261100, 1328578, 128915, 128785600],
    [119494830, 1122950, 237100, 1428052, 118067, 117948700],
    [117070590, 2115254, 232300, 2464932, 114606, 114491100],
  ]) {
    const v = calculate(
      gross,
      5,
      'CGST + SGST',
      [
        { mode: 'before', amount: difference },
        { mode: 'before', amount: charge },
      ],
      tds,
      true
    );
    assert.equal(v.note, note);
    assert.equal(v.after, 0);
    assert.equal(v.net, net);
    assert.equal(gross - v.note - tds - v.adjust, net);
  }
});
test('Net premium creates a debit even with withholding and unloading', () => {
  const v = calculate(10000000, 5, 'CGST + SGST', [
    { mode: 'before', amount: -500000 },
    { mode: 'after', amount: 200000 },
  ], 10525, false);
  assert.equal(v.kind, 'debit');
  assert.equal(v.note, -525000);
  assert.equal(v.net, 10314475);
  const half = calculate(10000, 5, 'CGST + SGST', [{mode:'before',amount:-20}], 22, false);
  assert.equal(half.note, -22);
  assert.equal(half.net, 10000);
  const zero = calculate(10000, 5, 'IGST', [
    {mode:'before',amount:-200}, {mode:'before',amount:200}
  ], 10, false);
  assert.equal(zero.kind, null);
  assert.equal(zero.net, 9990);
});
test('Payable offsets and expenses are outside GST', () => {
  const v = calculate(
    100000,
    5,
    'IGST',
    [
      { mode: 'before', amount: 10000 },
      { mode: 'payable', amount: 2500 },
      { mode: 'after', amount: 500 },
    ],
    100,
    false
  );
  assert.equal(v.net, 86400);
  assert.equal(v.note, 10500);
  assert.equal(paise(-9.18), -918);
  assert.deepEqual(taxPeriod('2026-03-31'), { year: '2025-26', quarter: 'Q4' });
  assert.deepEqual(taxPeriod('2026-04-01'), { year: '2026-27', quarter: 'Q1' });
});
