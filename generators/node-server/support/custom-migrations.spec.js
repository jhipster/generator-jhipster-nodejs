import { describe, expect, it } from 'expect-node';

import { registeredCustomMigrations } from './custom-migrations.js';

describe('registeredCustomMigrations', () => {
  it('gives the migrations of the developer an orm.config.ts registers, not the ones of the blueprint', () => {
    expect(
      registeredCustomMigrations(`import { config } from './config.ts';
import { CreateTables1570200270081 } from './migrations/1570200270081-CreateTables.ts';
import { AddedEntityBook7702121677000 } from './migrations/20231209113437-AddedEntityBook.ts';
import { AddedEntityConstraintsBook4702121677000 } from './migrations/4702121677000-AddedEntityConstraintsBook.ts';
import { fillPhones7800000000400 } from './migrations/7800000000400-fillPhones.ts';
import { schema7800000000000 } from './migrations/7800000000000-schema';
import { unused7800000000001 } from './migrations/7800000000001-unused.ts';
import { jsonMigration } from './migrations/support/json-migration.ts';

const migrations = [
  CreateTables1570200270081,
  AddedEntityBook7702121677000,
  AddedEntityConstraintsBook4702121677000,
  fillPhones7800000000400,
  schema7800000000000,
  // unused7800000000001,
  jsonMigration('20231209113437-AddedEntityBook'),
];
`),
    ).toEqual([
      { className: 'fillPhones7800000000400', fileName: '7800000000400-fillPhones' },
      { className: 'schema7800000000000', fileName: '7800000000000-schema' },
    ]);
  });
});
