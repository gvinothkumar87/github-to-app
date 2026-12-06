import { column, Schema, Table } from '@powersync/web';
import columns from './columns.json';
import config from './config.json';

export { columns, config };
export const streamNames = config.streams;
export const appSchema = new Schema({
  ...Object.fromEntries(Object.entries(columns).map(([name, fields]) => [name,
    new Table(Object.fromEntries(Object.entries(fields).map(([field, kind]) => [field,
      kind === 'number' ? column.real : kind === 'boolean' ? column.integer : column.text,
    ]))),
  ])),
  [config.manifestTable]: new Table({ version: column.integer }),
});
