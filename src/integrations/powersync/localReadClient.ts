import type { PowerSyncDatabase } from '@powersync/web';
import columns from './columns.json';
import config from './config.json';

type Relation = { table: string; local: string; foreign: string; many?: boolean };
type Selection = { fields: string[]; relations: { name: string; inner: boolean; definition: Relation; selection: Selection }[] };
const fields = columns as Record<string, Record<string, string>>;
const relations = config.relations as Record<string, Record<string, Relation>>;
const own = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key);
const field = (table: string, name: string) => {
  if (name !== 'id' && !own(fields[table] || {}, name)) throw new Error(`Unsupported local column ${table}.${name}`);
  return `"${name}"`;
};
function splitProjection(text: string) {
  const result: string[] = []; let depth = 0, start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '(') depth++;
    if (text[i] === ')') depth--;
    if (text[i] === ',' && depth === 0) { result.push(text.slice(start, i).trim()); start = i + 1; }
    if (depth < 0) throw new Error('Invalid local projection');
  }
  if (depth !== 0) throw new Error('Invalid local projection');
  result.push(text.slice(start).trim()); return result.filter(Boolean);
}
function selection(table: string, projection: string): Selection {
  const selected: Selection = { fields: [], relations: [] };
  for (const part of splitProjection(projection)) {
    const relation = /^(\w+)(?:![\w]+)?\s*\(([\s\S]*)\)$/.exec(part);
    if (relation) {
      const definition = relations[table]?.[relation[1]];
      if (!definition) throw new Error(`Unsupported local relation ${table}.${relation[1]}`);
      selected.relations.push({ name: relation[1], inner: part.includes('!inner'), definition, selection: selection(definition.table, relation[2]) });
    } else { if (part !== '*') field(table, part); selected.fields.push(part); }
  }
  return selected;
}
function decode(table: string, row: Record<string, any>) {
  return Object.fromEntries(Object.entries(row).map(([key, raw]) => {
    let value = raw; const kind = fields[table]?.[key];
    if (value != null && kind === 'json' && typeof value === 'string') value = JSON.parse(value);
    if (value != null && kind === 'boolean') value = Boolean(value);
    if (value != null && kind === 'timestamp' && typeof value === 'string') value = value.replace(' ', 'T');
    return [key, value];
  }));
}
function pick(row: any, selected: Selection) {
  return selected.fields.includes('*') ? { ...row } : Object.fromEntries(selected.fields.map(key => [key, row[key]]));
}
export function createLocalReadClient(database: Pick<PowerSyncDatabase, 'getAll'>) {
  return { from: (table: string) => new LocalSelect(database, table) };
}

// SELECT-only interface. Saves, validation, RPCs and uploads keep using Supabase.
class LocalSelect implements PromiseLike<any> {
  private selected: Selection = { fields: ['*'], relations: [] };
  private where: string[] = [];
  private parameters: unknown[] = [];
  private ordering: string[] = [];
  private count?: number;
  private offset = 0;
  private singular: 'single' | 'maybe' | undefined;
  constructor(private database: Pick<PowerSyncDatabase, 'getAll'>, private table: string) {
    if (!own(fields, table)) throw new Error(`Unsupported local table ${table}`);
  }
  select(projection = '*') { this.selected = selection(this.table, projection); return this; }
  private compare(name: string, operator: string, value: unknown) {
    const quoted = field(this.table, name);
    const timestamp = fields[this.table][name] === 'timestamp';
    this.where.push(value == null ? `${quoted} ${operator === '<>' ? 'IS NOT' : 'IS'} NULL`
      : timestamp ? `julianday(${quoted}) ${operator} julianday(?)` : `${quoted} ${operator} ?`);
    if (value != null) this.parameters.push(typeof value === 'boolean' ? Number(value) : value);
    return this;
  }
  eq(name: string, value: unknown) { return this.compare(name, '=', value); }
  neq(name: string, value: unknown) { return this.compare(name, '<>', value); }
  gt(name: string, value: unknown) { return this.compare(name, '>', value); }
  gte(name: string, value: unknown) { return this.compare(name, '>=', value); }
  lt(name: string, value: unknown) { return this.compare(name, '<', value); }
  lte(name: string, value: unknown) { return this.compare(name, '<=', value); }
  is(name: string, value: null | boolean) { return this.eq(name, value); }
  in(name: string, values: unknown[]) {
    this.where.push(values.length ? `${field(this.table, name)} IN (${values.map(() => '?').join(',')})` : '0');
    this.parameters.push(...values); return this;
  }
  or(expression: string) {
    const terms = expression.split(',').map(term => {
      const match = /^(\w+)\.eq\.([\w-]+)$/.exec(term.trim());
      if (!match) throw new Error('Unsupported local OR filter');
      this.parameters.push(match[2]); return `${field(this.table, match[1])} = ?`;
    });
    this.where.push(`(${terms.join(' OR ')})`); return this;
  }
  order(name: string, options?: { ascending?: boolean }) { this.ordering.push(`${field(this.table, name)} ${options?.ascending === false ? 'DESC' : 'ASC'}`); return this; }
  limit(value: number) { this.count = value; return this; }
  range(start: number, end: number) { this.offset = start; this.count = end - start + 1; return this; }
  single() { this.singular = 'single'; return this; }
  maybeSingle() { this.singular = 'maybe'; return this; }
  private async hydrate(table: string, rows: any[], selected: Selection): Promise<any[]> {
    const output = rows.map(row => pick(row, selected));
    for (const relation of selected.relations) {
      const { definition } = relation;
      const ids = [...new Set(rows.map(row => row[definition.local]).filter(value => value != null))];
      const related: any[] = [];
      for (let offset = 0; offset < ids.length; offset += 400) {
        const chunk = ids.slice(offset, offset + 400);
        const raw = await this.database.getAll<Record<string, any>>(`SELECT * FROM "${definition.table}" WHERE ${field(definition.table, definition.foreign)} IN (${chunk.map(() => '?').join(',')})`, chunk);
        related.push(...raw.map(row => decode(definition.table, row)));
      }
      const expanded = await this.hydrate(definition.table, related, relation.selection);
      const byKey = new Map<any, any[]>();
      related.forEach((row, index) => { const list = byKey.get(row[definition.foreign]) || []; list.push(expanded[index]); byKey.set(row[definition.foreign], list); });
      rows.forEach((row, index) => { const matches = byKey.get(row[definition.local]) || []; output[index][relation.name] = definition.many ? matches : matches[0] || null; });
    }
    return output;
  }
  private async run() {
    try {
      // EXISTS preserves inner-join filtering before pagination is applied.
      const inner = this.selected.relations.filter(item => item.inner).map(({ definition }) =>
        `EXISTS (SELECT 1 FROM "${definition.table}" AS related WHERE related.${field(definition.table, definition.foreign)} = "${this.table}".${field(this.table, definition.local)})`);
      let sql = `SELECT * FROM "${this.table}"`;
      const predicates = [...this.where, ...inner];
      if (predicates.length) sql += ` WHERE ${predicates.join(' AND ')}`;
      if (this.ordering.length) sql += ` ORDER BY ${this.ordering.join(', ')}`;
      const parameters = [...this.parameters];
      if (this.count != null) { sql += ' LIMIT ? OFFSET ?'; parameters.push(this.count, this.offset); }
      const raw = await this.database.getAll<Record<string, any>>(sql, parameters);
      const data = await this.hydrate(this.table, raw.map(row => decode(this.table, row)), this.selected);
      if (this.singular) {
        if (data.length > 1 || (this.singular === 'single' && data.length !== 1)) throw new Error('Expected a single local row');
        return { data: data[0] || null, error: null };
      }
      return { data, error: null };
    } catch (error) { return { data: null, error: error instanceof Error ? error : new Error(String(error)) }; }
  }
  then(fulfilled?: (value: any) => any, rejected?: (reason: any) => any) { return this.run().then(fulfilled, rejected); }
}
