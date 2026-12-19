import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

// Run against a disposable in-memory database with the canonical table and trigger definitions.
const platform = resolve(process.env.CLIENT_PLATFORM ?? '../client-platform');
const { PGlite } = createRequire(resolve(platform, 'test-tools/package.json'))('@electric-sql/pglite');
const read = file => readFileSync(resolve(platform, 'template/supabase/migrations', file), 'utf8');
const baseline = read('20261008022109_baseline.sql').replaceAll('\r', '');
const db = new PGlite();
const kinds = ['debit', 'credit'];
const scalar = async sql => Object.values((await db.query(sql)).rows[0])[0];
for (const table of ['customers', 'suppliers', 'customer_ledger', 'supplier_ledger', 'financial_audit_log', 'credit_notes', 'debit_notes']) {
  const start = baseline.indexOf(`CREATE TABLE "public"."${table}"`);
  assert.ok(start >= 0);
  await db.exec(baseline.slice(start, baseline.indexOf('\n);', start) + 3));
}
await db.exec('ALTER TABLE suppliers ADD PRIMARY KEY(id);');
for (const fn of ['update_supplier_balance', ...kinds.map(k => 'handle_' + k + '_note_ledger')]) {
  const start = baseline.indexOf(`CREATE FUNCTION "public"."${fn}"`);
  assert.ok(start >= 0);
  await db.exec(baseline.slice(start, baseline.indexOf('\n$$;', start) + 4));
}
for (const k of kinds) {
  await db.exec(baseline.split('\n').find(line => line.startsWith(`CREATE TRIGGER "${k}_note_ledger_trigger"`)));
}
await db.exec(read('20261217034903_supplier_debit_credit_notes.sql'));
const supplier = await scalar("INSERT INTO suppliers(name_english,code) VALUES ('Supplier','S') RETURNING id");
const other = await scalar("INSERT INTO suppliers(name_english,code) VALUES ('Other','O') RETURNING id");
const customer = await scalar('SELECT gen_random_uuid()');
// Reproduce two legacy postings before installing the protection.
const legacy = await scalar(`INSERT INTO credit_notes(customer_id,note_no,reason,amount)
  VALUES ('${customer}','OLD','Test',100) RETURNING id`);
const post = (role, kind, id) => `INSERT INTO ${role}_ledger(${role}_id,transaction_type,reference_id)
  VALUES ('${role === 'customer' ? customer : supplier}','${kind}_note','${id}')`;
await db.exec(post('customer', 'credit', legacy));
const snapshot = () => scalar('SELECT jsonb_agg(to_jsonb(l) ORDER BY id) FROM customer_ledger l');
const before = await snapshot();
await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; BEGIN;');
await db.exec(read('20261219040331_prevent_duplicate_note_ledger_postings.sql'));
await db.exec('COMMIT');
assert.deepEqual(await snapshot(), before);
const duplicate = sql => assert.rejects(db.exec(sql), err =>
  err.code === '23505' && err.message.includes('one_ledger_per_note'));
await duplicate(post('customer', 'credit', legacy));
await db.exec(`DELETE FROM customer_ledger WHERE id=(SELECT id FROM customer_ledger WHERE reference_id='${legacy}' LIMIT 1)`);
await duplicate(post('supplier', 'credit', legacy));
await db.exec(`DELETE FROM customer_ledger WHERE reference_id='${legacy}'`);
await db.exec(post('customer', 'credit', legacy));
await db.exec(`DELETE FROM credit_notes WHERE id='${legacy}'`);
assert.equal(await scalar('SELECT count(*)::int FROM private.note_posting_guard'), 0);
// Test as an ordinary ledger writer. An error must roll back the entire multi-row statement.
await db.exec('GRANT INSERT, SELECT ON customer_ledger TO authenticated; SET ROLE authenticated;');
await assert.rejects(db.query('SELECT * FROM private.note_posting_guard'), { code: '42501' });
await duplicate(post('customer', 'debit', legacy) + `, ('${customer}','debit_note','${legacy}')`);
assert.equal(await scalar('SELECT count(*)::int FROM customer_ledger'), 0);
await db.exec(post('customer', 'debit', legacy));
await duplicate(post('customer', 'debit', legacy));
await db.exec('RESET ROLE');
await db.exec(`DELETE FROM customer_ledger WHERE reference_id='${legacy}'`);
console.log('PASS legacy preservation, cancellation, multi-row rollback and restricted access');
for (const k of kinds) {
  const fields = "note_no,reason,amount";
  const values = "'S1','Test',100";
  await assert.rejects(db.exec(`INSERT INTO ${k}_notes(${fields}) VALUES (${values})`), /one_party/);
  await assert.rejects(db.exec(`INSERT INTO ${k}_notes(${fields},customer_id,supplier_id) VALUES (${values},'${customer}','${supplier}')`), /one_party/);
  await db.exec(`UPDATE suppliers SET is_active=false WHERE id='${supplier}'`);
  await assert.rejects(db.exec(`INSERT INTO ${k}_notes(${fields},supplier_id) VALUES (${values},'${supplier}')`), /disabled/);
  await db.exec(`UPDATE suppliers SET is_active=true WHERE id='${supplier}'`);
  const id = await scalar(`INSERT INTO ${k}_notes(${fields},supplier_id) VALUES (${values},'${supplier}') RETURNING id`);
  await duplicate(post('supplier', k, id));
  await duplicate(post('customer', k, id));
  await assert.rejects(db.exec(`UPDATE ${k}_notes SET supplier_id=null,customer_id='${customer}' WHERE id='${id}'`), /reissue/);
  assert.equal(await scalar(`SELECT count(*)::int FROM customer_ledger WHERE reference_id='${id}'`), 0);
  assert.equal(await scalar(`SELECT ${k}_amount::int FROM supplier_ledger WHERE reference_id='${id}'`), 100);
  await db.exec(`UPDATE ${k}_notes SET amount=75,supplier_id='${other}' WHERE id='${id}'`);
  assert.equal(await scalar(`SELECT balance::int FROM supplier_ledger WHERE supplier_id='${other}'`), k === 'credit' ? 75 : -75);
  await db.exec(`DELETE FROM ${k}_notes WHERE id='${id}'`);
  assert.equal(await scalar('SELECT count(*)::int FROM supplier_ledger'), 0);
  const payload = { customer_id: customer, note_no: 'C1', reason: 'Test', amount: 50, mill: 'Test', note_date: '2026-01-01' };
  const result = await scalar(`SELECT create_${k}_note_with_ledger('${JSON.stringify(payload)}','{}')`);
  await duplicate(post('customer', k, result.note_id));
  await duplicate(post('supplier', k, result.note_id));
  await db.exec(post('supplier', k, id));
  await duplicate(`UPDATE supplier_ledger SET reference_id='${result.note_id}' WHERE reference_id='${id}'`);
  await duplicate(post('supplier', k, id));
  await db.exec(`DELETE FROM supplier_ledger WHERE reference_id='${id}'`);
  assert.equal(await scalar(`SELECT count(*)::int FROM customer_ledger WHERE reference_id='${result.note_id}'`), 1);
  assert.equal(await scalar(`SELECT ${k}_amount::int FROM customer_ledger WHERE id='${result.ledger_id}'`), 50);
  await db.exec(`UPDATE ${k}_notes SET amount=65 WHERE id='${result.note_id}'`);
  assert.equal(await scalar(`SELECT ${k}_amount::int FROM customer_ledger WHERE id='${result.ledger_id}'`), 65);
  console.log('PASS customer and supplier', k, 'notes');
}
await db.close();
