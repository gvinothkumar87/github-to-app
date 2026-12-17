import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/services/combinedLedgerDetails.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});

function loadDetails(tables) {
  const supabase = {
    from: table => ({
      select: () => ({
        in: async (column, ids) => {
          assert.equal(column, 'id');
          assert.ok(ids.length);
          return { data: tables[table].filter(row => ids.includes(row.id)), error: null };
        },
      }),
    }),
  };
  const exports = {};
  new Function('exports', 'require', outputText)(exports, () => ({ supabase }));
  return exports.combinedLedgerDetails;
}

test('combined rows preserve statement order, balances and the correct printable bill for each role', async () => {
  const items = { name_english: 'Rice' };
  const load = loadDetails({
    customer_ledger: [{ id: '1', reference_id: 'sale' }, { id: '2', reference_id: 'receipt' }],
    supplier_ledger: [{ id: '1', reference_id: 'purchase' }, { id: '2', reference_id: 'payment' }],
    sales: [{ id: 'sale', items, customers: {id: 'c'}, quantity: 10, rate: 30, bill_serial_no: 'S1', lorry_no: 'TN01' }],
    purchases: [{ id: 'purchase', items, suppliers: {id: 's'}, quantity: 20, rate: 15, bill_serial_no: 'P1',
      inward_entries: {entry_date: '2026-12-01', lorry_no: 'TN02'} }],
    receipts: [{id: 'receipt', receipt_no: 'R1'}],
    supplier_payments: [{id: 'payment', payment_no: 'PY1'}],
  });
  const rows = await load([
    { source: 'Customer', id: '1', transaction_type: 'sale', balance: 300 },
    { source: 'Supplier', id: '1', transaction_type: 'purchase', balance: 0 },
    { source: 'Supplier', id: '2', transaction_type: 'payment', balance: 150 },
    { source: 'Customer', id: '2', transaction_type: 'receipt', balance: -50 },
  ]);
  assert.deepEqual(rows.map(row => row.balance), [300,0,150,-50]);
  assert.equal(rows[0].fullData.sale.bill_serial_no, 'S1');
  assert.equal(rows[1].fullData.purchase.bill_serial_no, 'P1');
  assert.equal(rows[1].entry_date, '2026-12-01');
  assert.equal(rows[1].quantity, 20);
  assert.equal(rows[1].rate, 15);
  assert.match(rows[1].description, /TN02.*P1/);
  assert.match(rows[2].description, /PY1/);
  assert.match(rows[3].description, /R1/);
  assert.equal(rows[2].fullData, undefined);
});

test('supplier notes resolve their own printable party and item', async () => {
  for (const type of ['debit_note', 'credit_note']) {
    const note = { id: 'n', note_no: 'N1', suppliers: { id: 's' }, items: { id: 'i' } };
    const load = loadDetails({ [type + 's']: [note] });
    const [row] = await load([{ source: 'Supplier', reference_id: 'n', transaction_type: type }]);
    assert.equal(row.fullData.supplier.id, 's');
    assert.equal(row.fullData.item.id, 'i');
    assert.equal(row.fullData.customer, undefined);
    assert.match(row.description, /N1/);
  }
});

test('missing bill details leave the original ledger transaction visible', async () => {
  const load = loadDetails({supplier_ledger: [{id:'x', reference_id:'gone'}], purchases: []});
  const [row] = await load([{id:'x', source:'Supplier', transaction_type:'purchase', description:'Old bill', balance:-500}]);
  assert.equal(row.description,'Old bill');
  assert.equal(row.balance,-500);
  assert.equal(row.fullData,undefined);
});
