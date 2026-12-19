import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const platform = resolve(process.env.CLIENT_PLATFORM ?? '../client-platform');
const { PGlite } = createRequire(resolve(platform, 'test-tools/package.json'))('@electric-sql/pglite');
const read = file => readFileSync(resolve(platform, 'template/supabase/migrations', file), 'utf8');
const baseline = read('20261008022109_baseline.sql').replaceAll('\r', '');
const db = new PGlite();
const scalar = async sql => Object.values((await db.query(sql)).rows[0])[0];
await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT NULL::uuid';`);
for (const table of ['customers','suppliers','customer_ledger','supplier_ledger','financial_audit_log','transactions',
                     'receipts','supplier_payments','profiles','customer_ledger_mapping','ledgers']) {
  const start = baseline.indexOf(`CREATE TABLE "public"."${table}"`);
  assert.ok(start >= 0,table);
  await db.exec(baseline.slice(start, baseline.indexOf('\n);', start) + 3));
}
for (const fn of ['calculate_customer_balance','validate_ledger_reference','update_supplier_balance','handle_receipt_ledger','process_transaction','generate_receipt_no','create_receipt_with_ledger','prevent_receipt_deletion_with_ledger']) {
  const start = baseline.indexOf(`CREATE FUNCTION "public"."${fn}"`);
  assert.ok(start >= 0,fn);
  await db.exec(baseline.slice(start, baseline.indexOf('\n$$;', start) + 4));
}
for (const name of ['auto_calculate_customer_balance','validate_ledger_reference_trigger','receipt_ledger_trigger','check_receipt_ledger_before_delete'])
  await db.exec(baseline.split('\n').find(line => line.startsWith(`CREATE TRIGGER "${name}"`)));
await db.exec(read('20261022164922_fix_manual_customer_receipt_transaction_deletion.sql'));
const actor = await scalar('SELECT gen_random_uuid()');
const customer = await scalar("INSERT INTO customers(name_english,code) VALUES ('Customer','C') RETURNING id");
const supplier = await scalar("INSERT INTO suppliers(name_english,code) VALUES ('Supplier','S') RETURNING id");
const legacy = no => `SELECT create_receipt_with_ledger('{"receipt_no":"${no}","amount":75,"receipt_date":"2026-11-01","customer_id":"${customer}","payment_method":"Cash","created_by":"${actor}"}',
'{"customer_id":"${customer}","credit_amount":75,"transaction_date":"2026-11-01","description":"Received to Cash"}')`;
const old = await scalar(legacy('RCP000001'));
const count = id => scalar(`SELECT count(*) FROM customer_ledger WHERE reference_id='${id}'`);
assert.equal(await count(old.receipt_id),2);
await db.exec('BEGIN;');
await db.exec(read('20261219042025_atomic_party_payment_postings.sql'));
await db.exec('COMMIT');
assert.equal(await count(old.receipt_id),2);
const fixed = await scalar(legacy('RCP000002'));
assert.equal(await count(fixed.receipt_id),1);
assert.equal(await scalar(`SELECT credit_amount FROM customer_ledger WHERE id='${fixed.ledger_id}'`),'75');
const post = (kind,key,amount=45,extra={}) => `SELECT post_manual_party_payment('${actor}','${kind}','${JSON.stringify({
  party_id:kind==='receipt'?customer:supplier,method:'Cash',amount,date:'2026-11-02',request_id:key,...extra})}')`;
for (const [kind,table,ledger] of [['receipt','receipts','customer_ledger'],['payment','supplier_payments','supplier_ledger']]) {
  const result = await scalar(post(kind,'retry'));
  const id = result[kind].id;
  const tx = result.transaction[0].id;
  assert.equal((await scalar(post(kind,'retry')))[kind].id,id);
  await assert.rejects(scalar(post(kind,'retry',46)),/request changed/);
  const ref = `reference_id='${id}'`;
  assert.equal(await scalar(`SELECT count(*) FROM ${ledger} WHERE ${ref}`),1);
  await assert.rejects(db.exec(`DELETE FROM ${ledger} WHERE ${ref}`),/exactly one/);
  await assert.rejects(db.exec(`UPDATE ${ledger} SET transaction_date='2026-10-01' WHERE ${ref}`),/exactly one/);
  await assert.rejects(db.exec(`INSERT INTO ${ledger} SELECT * FROM ${ledger} WHERE ${ref}`),/exactly one/);
  await assert.rejects(db.exec(`UPDATE transactions SET amount=9 WHERE id='${tx}'`),/Reverse/);
  await db.exec(`DELETE FROM transactions WHERE id='${tx}'`);
  assert.equal(await scalar(`SELECT count(*) FROM ${ledger} WHERE ${ref}`),0);
  assert.equal(await scalar(`SELECT count(*) FROM ${table} WHERE id='${id}'`),0);
  await assert.rejects(scalar(post(kind,'retry')),/no rows/);
}
await db.exec('ALTER TABLE transactions ADD CHECK (amount<>999)');
for (const kind of ['receipt','payment']) {
  await assert.rejects(scalar(post(kind,'rollback',999)),/check constraint/);
}
for (const table of ['receipts','supplier_payments','transactions'])
  assert.equal(await scalar(`SELECT count(*) FROM ${table} WHERE amount=999`),0);
assert.equal(await scalar('SELECT count(*) FROM private.party_payment_requests'),2);
const bank = await scalar(`INSERT INTO ledgers(name,created_by) VALUES ('BANK','${actor}') RETURNING id`);
const mapped = await scalar(`INSERT INTO ledgers(name,created_by) VALUES ('Customer','${actor}') RETURNING id`);
await db.exec(`INSERT INTO customer_ledger_mapping(customer_id,ledger_id,created_by) VALUES ('${customer}','${mapped}','${actor}')`);
for (const [key,extra] of [['bank',{method:'Bank'}],['sales',{sales_transfer:true,ledger_id:bank}]]) {
  const result = await scalar(post('receipt',key,55,extra));
  const tx = result.transaction[0];
  assert.equal(tx.type,'transfer');
  assert.equal(tx.ledger_id,bank);
  assert.equal(tx.source_ledger_id,mapped);
  assert.equal(tx.attached_bill,result.receipt_no);
  assert.equal(await count(result.receipt.id),1);
}
const payment = await scalar(post('payment','bank',55,{method:'Bank'}));
assert.equal(payment.transaction[0].source_ledger_id,bank);
const mobile = {mobile_number:'MOB-001',mobile_id:await scalar('SELECT gen_random_uuid()')};
const upload = post('receipt','offline',55,mobile);
assert.equal((await scalar(upload)).receipt.id,mobile.mobile_id);
assert.equal((await scalar(upload)).receipt_no,mobile.mobile_number);
assert.equal(await count(mobile.mobile_id),1);
await assert.rejects(db.exec(`INSERT INTO supplier_payments(payment_no,supplier_id,amount,payment_method)
  VALUES ('SP999','${supplier}',10,'Cash')`),/exactly one/);
await assert.rejects(db.exec(`INSERT INTO supplier_ledger(supplier_id,transaction_type,reference_id,debit_amount)
  VALUES ('${supplier}','payment',gen_random_uuid(),10)`),/exactly one/);
await db.exec(`BEGIN;
  INSERT INTO supplier_payments(payment_no,supplier_id,amount,payment_method) VALUES ('SP999','${supplier}',10,'Cash');
  INSERT INTO supplier_ledger(supplier_id,transaction_type,reference_id,debit_amount,credit_amount,transaction_date)
    SELECT supplier_id,'payment',id,amount,0,payment_date FROM supplier_payments WHERE payment_no='SP999';
  COMMIT;`);
assert.equal(await scalar('SELECT generate_payment_no()'),'SP1000');
await scalar(legacy('RCP999999'));
assert.equal(await scalar('SELECT generate_receipt_no()'),'RCP1000000');
assert.equal(await scalar("SELECT has_function_privilege('authenticated','post_manual_party_payment(uuid,text,jsonb)','execute')"),false);
console.log('Payment integrity checks passed');
await db.close();

