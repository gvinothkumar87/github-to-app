import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const root = resolve(process.env.CLIENT_PLATFORM ?? '../client-platform');
const { PGlite } = createRequire(resolve(root, 'test-tools/package.json'))('@electric-sql/pglite');
const db = new PGlite();
const read = file => readFileSync(resolve(root, 'template/supabase/migrations', file), 'utf8').replaceAll('\r','');
const base = read('20261008022109_baseline.sql');
const scalar = async (sql, params=[]) => Object.values((await db.query(sql,params)).rows[0])[0];
const uuid = () => scalar('select gen_random_uuid()');
await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA auth;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT gen_random_uuid()';
  GRANT USAGE ON SCHEMA auth TO authenticated;`);
for (const table of ['receipts','customers','sales','items','customer_ledger','customer_ship_addresses','outward_entries','stock_ledger']) {
  const start = base.indexOf(`CREATE TABLE "public"."${table}"`);
  assert.ok(start>=0,table);
  await db.exec(base.slice(start,base.indexOf('\n);',start)+3));
  await db.exec(`ALTER TABLE ${table} ADD PRIMARY KEY(id)`);
}
for (const fn of ['validate_ledger_reference','prevent_sale_deletion_with_ledger','calculate_customer_balance','handle_sale_stock','update_updated_at_column']) {
  const start = base.indexOf(`CREATE FUNCTION "public"."${fn}"`);
  assert.ok(start>=0,fn);
  await db.exec(base.slice(start,base.indexOf('\n$$;',start)+4));
}
for (const name of ['auto_calculate_customer_balance','validate_ledger_reference_trigger','check_sale_ledger_before_delete','handle_sale_stock_trigger','handle_sale_stock_update','update_sales_updated_at']) {
  await db.exec(base.split('\n').find(l=>l.startsWith(`CREATE TRIGGER "${name}"`)));
}
await db.exec('GRANT SELECT,UPDATE,DELETE,INSERT ON ALL TABLES IN SCHEMA public TO authenticated');
await db.exec(read('20261219052357_atomic_multi_product_bill_edit.sql'));
assert.equal(await scalar("SELECT has_function_privilege('anon','edit_sales_invoice(jsonb,jsonb,jsonb)','execute')"),false);
await db.exec('SET ROLE authenticated');
const customer = name => scalar("INSERT INTO customers(name_english,code) VALUES ($1,$1) RETURNING id",[name]);
const a=await customer('A'), b=await customer('B'), c=await customer('C');
const item=await scalar("INSERT INTO items(name_english,code,gst_percentage) VALUES ('Rice','R',5) RETURNING id");
const day='2026-06-01';
const dispatch=await scalar(`INSERT INTO outward_entries(serial_no,customer_id,item_id,lorry_no,driver_mobile,empty_weight)
  VALUES (1,'${a}','${item}','Truck','000',1) RETURNING id`);
const createLine = (price,entry=null) => scalar(`INSERT INTO sales(customer_id,item_id,bill_serial_no,quantity,rate,total_amount,sale_date,outward_entry_id)
  VALUES ($1,$2,'B1',1,$3,$3,$4,$5) RETURNING id`,[a,item,price,day,entry]);
const first=await createLine(600,dispatch), second=await createLine(400);
const other=await uuid();
const refs = [await uuid(),await uuid(),other,await uuid(),await uuid()];
for (const [i,id] of refs.entries()) {
  await db.query('INSERT INTO receipts(id,receipt_no,customer_id,amount) VALUES ($1,$2,$3,$4)',
    [id,'R'+i,[a,b,c,a,b][i],[20,30,5000,10,15][i]]);
}
await db.exec(`INSERT INTO customer_ledger(customer_id,transaction_type,reference_id,transaction_date,credit_amount,created_at)
  VALUES ('${a}','receipt','${refs[0]}','${day}',20,'2026-06-01 07:00'),
    ('${b}','receipt','${refs[1]}','${day}',30,'2026-06-01 08:00'),
    ('${c}','receipt','${other}','${day}',5000,'2026-06-01 09:00'),
    ('${a}','receipt','${refs[3]}','2026-06-02',10,'2026-06-02'),
    ('${b}','receipt','${refs[4]}','2026-06-02',15,'2026-06-02');
  INSERT INTO customer_ledger(customer_id,transaction_type,reference_id,transaction_date,debit_amount,created_at)
    VALUES ('${a}','sale','${first}','${day}',1000,'2026-06-01 10:00')`);
const lines=()=>scalar(`SELECT jsonb_agg(jsonb_build_object('id',id,'version',updated_at,'item_id',item_id,'quantity',quantity,'rate',rate) ORDER BY id)
  FROM sales WHERE bill_serial_no='B1'`);
const bill={old_customer:a,customer_id:b,old_date:day,sale_date:day,old_no:'B1',bill_serial_no:'B1'};
const save=(rows,details=bill)=>scalar('SELECT edit_sales_invoice($1,$2)',[JSON.stringify(details),JSON.stringify(rows)]);
const balances=customer=>scalar(`SELECT jsonb_agg(balance ORDER BY transaction_date,created_at,id) FROM customer_ledger WHERE customer_id=$1`,[customer]);
const snapshot=()=>scalar(`SELECT jsonb_build_array((SELECT jsonb_agg(s ORDER BY id) FROM sales s),
  (SELECT jsonb_agg(l ORDER BY id) FROM customer_ledger l),(SELECT jsonb_agg(o ORDER BY id) FROM outward_entries o))`);
const before=await snapshot();
const original=await lines();
await assert.rejects(save(original.slice(0,1)),/incomplete/);
await assert.rejects(save([original[0],original[0]]),/submit each line/);
await assert.rejects(save([original[0],{...original[1],rate:0}]),/positive/);
await assert.rejects(save([{...original[0],version:'2020-01-01'},original[1]]),/incomplete/);
await db.exec(`RESET ROLE;
  CREATE FUNCTION reject_move() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'Simulated ledger failure'; END $$;
  CREATE TRIGGER reject_move BEFORE UPDATE OF customer_id ON customer_ledger
    FOR EACH ROW EXECUTE FUNCTION reject_move();
  SET ROLE authenticated;`);
await assert.rejects(save(original),/Simulated ledger failure/);
await db.exec('RESET ROLE; DROP TRIGGER reject_move ON customer_ledger; SET ROLE authenticated');
assert.deepEqual(await snapshot(),before);
const result=await save(original);
assert.equal(result.total,1000);
assert.equal(await scalar("SELECT count(*) FROM sales WHERE customer_id=$1",[b]),2);
assert.equal(await scalar("SELECT customer_id FROM outward_entries"),b);
assert.deepEqual(await balances(a),[-20,-30]);
assert.deepEqual(await balances(b),[-30,970,955]);
assert.deepEqual(await balances(c),[-5000]);
await assert.rejects(save(original),/incomplete/);
console.log('PASS combined transfer, unchanged tax, stale/partial edits and rollback');
const reverse={...bill,old_customer:b,customer_id:a};
const changed=await lines();
changed.find(row=>row.id===second).rate=500;
assert.equal((await save(changed,reverse)).total,1125);
assert.deepEqual(await balances(b),[-30,-45]);
assert.deepEqual(await balances(a),[-20,1105,1095]);
await db.exec(`UPDATE customer_ledger SET debit_amount=600 WHERE reference_id='${first}';
  INSERT INTO customer_ledger(customer_id,transaction_type,reference_id,transaction_date,debit_amount,created_at)
  VALUES ('${a}','sale','${second}','${day}',525,'2026-06-01 11:00');`);
await save(await lines());
assert.deepEqual(await balances(a),[-20,-30]);
assert.deepEqual(await balances(b),[-30,570,1095,1080]);
console.log('PASS rate change, reverse move and one posting per product');
await db.exec(`DELETE FROM customer_ledger WHERE reference_id='${second}';
  UPDATE customer_ledger SET debit_amount=1125 WHERE reference_id='${first}'`);
const remove=await lines();
remove.find(row=>row.id===first).removed=true;
await save(remove,reverse);
assert.deepEqual(await balances(a),[-20,505,495]);
assert.deepEqual(await balances(b),[-30,-45]);
assert.equal(await scalar("SELECT reference_id FROM customer_ledger WHERE transaction_type='sale'"),second);
await save(await lines(),{...bill,sale_date:'2026-06-03'});
assert.deepEqual(await balances(a),[-20,-30]);
assert.deepEqual(await balances(b),[-30,-45,480]);
await save(await lines(),{...reverse,old_date:'2026-06-03'});
assert.deepEqual(await balances(a),[-20,505,495]);
assert.deepEqual(await balances(b),[-30,-45]);
await db.exec("DELETE FROM customer_ledger WHERE transaction_type='sale'");
await assert.rejects(save(await lines()),/Missing/);
assert.equal(await scalar('SELECT customer_id FROM sales'),a);
console.log('PASS combined reference reassignment and missing posting protection');
await db.close();
