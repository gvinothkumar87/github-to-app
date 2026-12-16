// Isolated database test. Provide @electric-sql/pglite 0.3.14 on NODE_PATH.
const { PGlite } = require('@electric-sql/pglite');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const read = file => readFileSync(resolve(__dirname,'../../client-platform/template/supabase/migrations',file),'utf8');
const baseline = read('20261008022109_baseline.sql');
async function test() {
  const db = new PGlite();
  const query = async (sql,params=[]) => (await db.query(sql,params)).rows;
  const run = sql => db.exec(sql);
  await run(`
    CREATE ROLE authenticated;
    CREATE ROLE anon;
    CREATE SCHEMA auth;
    GRANT USAGE ON SCHEMA auth TO authenticated;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT '00000000-0000-0000-0000-000000000001'::uuid $$;
  `);
  for (const table of ['customers','suppliers','customer_ledger','supplier_ledger']) {
    const start = baseline.indexOf('CREATE TABLE "public"."' + table + '" (');
    await run(baseline.slice(start,baseline.indexOf(');',start)+2));
    await run('ALTER TABLE '+table+' ADD PRIMARY KEY(id); GRANT SELECT,INSERT,UPDATE ON '+table+' TO authenticated;');
  }
  await run(read('20261205072104_add_party_nicknames.sql'));
  await run(read('20261216122059_customer_supplier_party_links_and_statement.sql'));
  await run('SET ROLE authenticated');
  const save = async (role,code,other=null,id=null) => (await query(
    'SELECT save_dual_party($1,$2,$3,$4) id',[role,id,JSON.stringify({name_english:'Party '+code,code,opening_balance:100}),other]))[0].id;
  const statement = async (role,id,from=null,to=null,offset=0) => (await query(
    'SELECT combined_party_statement($1,$2,$3,$4,$5) result',[role,id,from,to,offset]))[0].result;
  const cid = await save('customer','CUST001');
  const [{supplier_id:sid}] = await query('SELECT supplier_id FROM customer_supplier_links');
  assert.equal((await statement('supplier',sid)).opening,100);
  assert.equal((await query('SELECT code FROM suppliers'))[0].code,'SUP001');
  await assert.rejects(save('customer','CUST002',sid),/duplicate key/);
  assert.equal((await query('SELECT * FROM customers')).length,1);
  await query(`INSERT INTO customer_ledger(customer_id,transaction_date,transaction_type,reference_id,debit_amount,credit_amount)
    VALUES($1,'2026-01-01','sale',gen_random_uuid(),500,0),($1,'2026-01-02','receipt',gen_random_uuid(),0,200)`,[cid]);
  await run("INSERT INTO customer_ledger(customer_id,transaction_date,transaction_type,reference_id,debit_amount,credit_amount) SELECT customer_id,transaction_date,transaction_type,reference_id,debit_amount,credit_amount FROM customer_ledger WHERE transaction_type='receipt'");
  await query(`INSERT INTO supplier_ledger(supplier_id,transaction_date,transaction_type,reference_id,debit_amount,credit_amount)
    VALUES($1,'2026-01-03','purchase',gen_random_uuid(),0,700),($1,'2026-01-04','payment',gen_random_uuid(),150,0)`,[sid]);
  const full=await statement('customer',cid);
  assert.deepEqual(full,await statement('supplier',sid));
  assert.deepEqual(full.rows.map(r=>r.balance),[600,400,-300,-150]);
  const partial=await statement('customer',cid,'2026-01-02','2026-01-03');
  assert.deepEqual([partial.count,partial.opening,partial.closing,partial.debit,partial.credit],[2,600,-300,0,900]);
  const supplier=await save('supplier','SUP002');
  assert.equal((await statement('supplier',supplier)).customer_code,'CUST002');
  const [{id:c}]=await query("INSERT INTO customers(code,name_english,opening_balance) VALUES('CUST003','Existing',-25) RETURNING id");
  const [{id:s}]=await query("INSERT INTO suppliers(code,name_english) VALUES('SUP003','Existing') RETURNING id");
  assert.equal(await statement('customer',c),null);
  await save('supplier','SUP003',c,s);
  assert.equal((await statement('supplier',s)).opening,75);
  await query("INSERT INTO supplier_ledger(supplier_id,transaction_date,transaction_type,reference_id,credit_amount) SELECT $1,current_date,'purchase',gen_random_uuid(),1 FROM generate_series(1,51)",[s]);
  const tail=await statement('supplier',s,null,null,50);
  assert.deepEqual([tail.count,tail.rows.length,tail.rows[0].balance],[51,1,24]);
  await run('RESET ROLE; SET ROLE anon');
  await assert.rejects(statement('customer',cid),/permission denied/);
  await assert.rejects(save('supplier','SUP004'),/permission denied/);
  await db.close();
  console.log('PASS dual-role creation, existing links, rollback, both ledgers, deduplication, date carry-forward, pagination and grants');
}
test().catch(e=>{console.error(e.message,e.where,e.detail,e.stack);process.exitCode=1;});
