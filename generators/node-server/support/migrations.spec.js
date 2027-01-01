import { describe, expect, it } from 'expect-node';

import {
  CONSTRAINTS_TIMESTAMP_OFFSET,
  FAKE_DATA_TIMESTAMP_OFFSET,
  MIGRATION_TIMESTAMP_OFFSET,
  changedColumnFields,
  changelogChanges,
  changelogDateToTimestamp as toTimestamp,
  changelogMigrations,
  constraintsMigration,
  entityMigration,
  entityRecreations,
  fakeDataMigration,
  fieldColumn,
  foreignKeyActions,
  joinTable,
  jsonMigration,
  jsonMigrationChecksum,
  migrationOfFile,
  primaryKeyColumn,
  typeormCamelCase,
  typescriptColumnType,
  updatedConstraintsMigration,
  updatedEntityMigration,
  updatedFakeDataMigration,
  updatedRequiredFieldsMigration,
  userAuthorityJoinTable,
} from './migrations.js';

/** The timestamp of a changelogDate (yyyyMMddHHmmss), in UTC like the changelogDateForRecent of JHipster. */
const changelogDateToTimestamp = changelogDate =>
  Date.parse(changelogDate.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/, '$1-$2-$3T$4:$5:$6Z'));

/** An entity with the properties JHipster prepares: the date of its changelogDate and its persistable relationships. */
const entity = ({ fields = [], relationships = [], ...properties }) => ({
  ...properties,
  fields,
  relationships,
  persistableRelationships: relationships.filter(relationship => relationship.persistableRelationship),
  changelogDateForRecent: properties.changelogDate ? new Date(changelogDateToTimestamp(properties.changelogDate)) : undefined,
});

/** A relationship with the properties JHipster prepares: its type flags, its owner side and whether it has a join table. */
const relationship = ({ relationshipType, ownerSide = relationshipType === 'many-to-one', ...properties }) => ({
  relationshipType,
  relationshipManyToOne: relationshipType === 'many-to-one',
  relationshipOneToOne: relationshipType === 'one-to-one',
  relationshipManyToMany: relationshipType === 'many-to-many',
  ownerSide,
  persistableRelationship: ownerSide,
  shouldWriteJoinTable: relationshipType === 'many-to-many' && ownerSide,
  ...properties,
});

const primaryKey = { name: 'id', typeUUID: false, autoGenerate: true };
const region = entity({ name: 'Region', entityClass: 'Region', entityTableName: 'region', changelogDate: '20231215172515', primaryKey });
const gadget = entity({
  name: 'Gadget',
  entityClass: 'Gadget',
  entityTableName: 'gadget',
  changelogDate: '20231215172915',
  primaryKey: { name: 'id', typeUUID: true, autoGenerate: true },
});
const user = entity({ entityClass: 'User', entityTableName: 'jhi_user', builtIn: true, primaryKey });

/** A field with the validation flags JHipster prepares from its rules. */
const field = ({ fieldValidateRules = [], ...properties }) => ({
  fieldValidate: fieldValidateRules.length > 0,
  fieldValidateRules,
  fieldValidationRequired: fieldValidateRules.includes('required'),
  fieldValidationUnique: fieldValidateRules.includes('unique'),
  fieldValidationMaxlength: fieldValidateRules.includes('maxlength'),
  ...properties,
});

/** The change of a kind of the changes of a migration, the first one. */
const change = (migration, kind) => migration.changes.find(each => kind in each)?.[kind];

describe('fieldColumn', () => {
  it('should give a column of a TypeScript type without a migration type a String', () => {
    expect(fieldColumn(field({ fieldNameAsDatabaseColumn: 'data', nodejsFieldType: 'any', fieldType: 'AnyBlob' }))).toMatchObject({
      type: 'String',
    });
  });

  it('should give the column of a field without column type the type of its TypeScript property', () => {
    expect(fieldColumn(field({ fieldNameAsDatabaseColumn: 'name', nodejsFieldType: 'string', fieldType: 'String' }))).toEqual({
      name: 'name',
      type: 'String',
      nullable: true,
      unique: false,
    });
  });

  it('should give the column type, the length of maxlength, required and unique', () => {
    expect(
      fieldColumn(
        field({
          fieldNameAsDatabaseColumn: 'code',
          nodejsColumnType: 'varchar',
          fieldType: 'String',
          fieldValidateRules: ['required', 'unique', 'maxlength'],
          fieldValidateRulesMaxlength: 3,
        }),
      ),
    ).toEqual({ name: 'code', type: 'varchar', length: 3, nullable: false, unique: true });
  });

  it('should give a BigDecimal the precision and the scale of its @Column', () => {
    expect(fieldColumn(field({ fieldNameAsDatabaseColumn: 'area', nodejsColumnType: 'decimal', fieldType: 'BigDecimal' }))).toEqual({
      name: 'area',
      type: 'decimal',
      precision: 21,
      scale: 2,
      nullable: true,
      unique: false,
    });
  });

  it('should give an enum the names of its values, like the column of a Java enum', () => {
    const column = fieldColumn(
      field({
        fieldName: 'kind',
        fieldNameAsDatabaseColumn: 'kind',
        nodejsColumnType: 'enum',
        fieldType: 'Kind',
        fieldIsEnum: true,
        fieldValues: "BIG,SMALL (it's small)",
        enumValues: [
          { name: 'BIG', value: 'BIG' },
          { name: 'SMALL', value: "it's small" },
        ],
      }),
    );
    expect(column.enum).toEqual(['BIG', 'SMALL']);
  });

  it('should give a binary blob its column only, its content type being a field of its own', () => {
    expect(
      fieldColumn(
        field({ fieldNameAsDatabaseColumn: 'flag', nodejsColumnType: 'blob', fieldType: 'byte[]', fieldTypeBlobContent: 'image' }),
      ),
    ).toEqual({ name: 'flag', type: 'blob', nullable: true, unique: false });
  });
});

describe('updatedConstraintsMigration', () => {
  it('should replace the foreign key of a relationship changed in its onDelete, restoring it on the down', () => {
    const owned = relationship({
      relationshipType: 'many-to-one',
      relationshipFieldName: 'region',
      relationshipName: 'region',
      otherEntity: region,
      options: { onDelete: 'CASCADE' },
    });
    const owner = entity({ entityClass: 'Owner', entityTableName: 'owner', primaryKey, relationships: [owned] });
    const changelog = { previousEntity: { fields: [], relationships: [{ relationshipName: 'region' }] }, recreatedRelationships: [] };
    const changes = changelogChanges(
      {
        ...changelog,
        addedFields: [],
        removedFields: [],
        addedRelationships: [],
        removedRelationships: [],
        optionsChangedRelationships: ['region'],
      },
      owner,
      [],
    );
    const migration = updatedConstraintsMigration({ entity: owner, changelogDate: '20231215172715', ...changes });
    const foreignKey = { baseTableName: 'owner', baseColumnNames: 'regionId', referencedTableName: 'region', referencedColumnNames: 'id' };
    const drop = { dropForeignKeyConstraint: { baseTableName: 'owner', baseColumnNames: 'regionId' } };
    // Dropped and added again with its new actions, like the changelog of Liquibase, and with the ones it had on the rollback.
    expect(migration.changes).toEqual([drop, { addForeignKeyConstraint: { ...foreignKey, onDelete: 'CASCADE' } }]);
    expect(migration.rollback).toEqual([drop, { addForeignKeyConstraint: foreignKey }]);
  });
});

describe('entityMigration', () => {
  it('should give a foreign key the onDelete and the onUpdate of its relationship, like the changelog of Liquibase', () => {
    const owner = entity({
      entityTableName: 'owner',
      changelogDate: '20231215172715',
      primaryKey,
      relationships: [
        relationship({
          relationshipType: 'many-to-one',
          relationshipFieldName: 'region',
          otherEntity: region,
          options: { onDelete: 'CASCADE', onUpdate: 'SET NULL' },
        }),
      ],
    });
    expect(change(constraintsMigration(owner), 'addForeignKeyConstraint')).toMatchObject({
      onDelete: 'CASCADE',
      onUpdate: 'SET NULL',
    });
  });

  it('should leave out another value of onDelete, like JHipster', () => {
    expect(foreignKeyActions({ options: { onDelete: 'unknown' } })).toEqual({});
    expect(foreignKeyActions({})).toEqual({});
  });

  it('should add a primary key of an entity with a UUID, generated', () => {
    expect(change(entityMigration(gadget), 'createTable').columns[0]).toEqual({
      name: 'id',
      type: 'uuid',
      generated: 'uuid',
      constraints: { primaryKey: true },
    });
  });

  it('should add a String primary key, a varchar the entity generates, and the join columns referencing it', () => {
    const venue = entity({ entityTableName: 'venue', changelogDate: '20231215172715', primaryKey: { name: 'id', typeString: true } });
    const show = entity({
      entityTableName: 'show',
      changelogDate: '20231215172815',
      primaryKey,
      relationships: [relationship({ relationshipType: 'many-to-one', relationshipFieldName: 'venue', otherEntity: venue })],
    });
    expect(change(entityMigration(venue), 'createTable').columns[0]).toEqual({
      name: 'id',
      type: 'String',
      constraints: { primaryKey: true },
    });
    expect(change(entityMigration(show), 'createTable').columns[1]).toEqual({ name: 'venueId', type: 'String' });
  });

  it('should not generate a primary key the client gives', () => {
    const column = primaryKeyOf =>
      change(entityMigration(entity({ entityTableName: 'plan', changelogDate: '20231215172715', primaryKey: primaryKeyOf })), 'createTable')
        .columns[0];
    const primary = { constraints: { primaryKey: true } };
    expect(column({ name: 'slug', typeString: true })).toEqual({ name: 'slug', type: 'String', ...primary });
    expect(column({ name: 'code' })).toEqual({ name: 'code', type: 'Number', ...primary });
    expect(column({ name: 'key', typeUUID: true })).toEqual({ name: 'key', type: 'uuid', ...primary });
  });

  it('should keep the generated id of the built-in User, whose String id of OAuth2 the server does not store', () => {
    const oauth2User = entity({
      entityTableName: 'jhi_user',
      builtIn: true,
      builtInUser: true,
      primaryKey: { name: 'id', typeString: true },
    });
    const note = entity({
      entityTableName: 'note',
      changelogDate: '20231215172915',
      primaryKey,
      relationships: [relationship({ relationshipType: 'many-to-one', relationshipFieldName: 'user', otherEntity: oauth2User })],
    });
    expect(primaryKeyColumn(oauth2User)).toEqual({ name: 'id', type: 'Number', primary: true, generated: 'increment' });
    expect(change(entityMigration(note), 'createTable').columns[1]).toEqual({ name: 'userId', type: 'Number' });
  });

  it('should add the table, with the primary key, the fields and the join columns, named like TypeORM', () => {
    const country = entity({
      entityClass: 'Country',
      entityTableName: 'country',
      changelogDate: '20231215172615',
      primaryKey,
      fields: [{ id: true }, field({ fieldNameAsDatabaseColumn: 'name', nodejsFieldType: 'string', fieldType: 'String' })],
      relationships: [
        relationship({ relationshipType: 'many-to-one', relationshipFieldName: 'region', columnRequired: true, otherEntity: region }),
        relationship({ relationshipType: 'one-to-one', ownerSide: true, relationshipFieldName: 'gadget', otherEntity: gadget }),
        relationship({ relationshipType: 'one-to-many', relationshipFieldName: 'countries', otherEntity: region }),
      ],
    });
    const timestamp = Date.UTC(2023, 11, 15, 17, 26, 15);
    expect(entityMigration(country)).toEqual({
      timestamp,
      className: `AddedEntityCountry${timestamp}`,
      fileName: '20231215172615-AddedEntityCountry',
      comment: 'Added the entity Country.',
      changes: [
        {
          createTable: {
            tableName: 'country',
            // Like the columns of a Liquibase changelog: nullable unless their constraints say otherwise.
            columns: [
              { name: 'id', type: 'Number', autoIncrement: true, constraints: { primaryKey: true } },
              { name: 'name', type: 'String' },
              // Not null, the join column of a required relationship.
              { name: 'regionId', type: 'Number', constraints: { nullable: false } },
              { name: 'gadgetId', type: 'uuid' },
            ],
            relationUniques: ['gadgetId'],
          },
        },
      ],
      rollback: [{ dropTable: { tableName: 'country' } }],
    });
  });
});

describe('constraintsMigration', () => {
  it('should give the foreign keys of a join table the actions of each side, like the changelog of Liquibase', () => {
    const tag = entity({ ...region, entityClass: 'Tag', entityTableName: 'tag' });
    const book = entity({ ...region, entityClass: 'Book', entityTableName: 'book' });
    const tags = relationship({
      relationshipType: 'many-to-many',
      ownerSide: true,
      columnName: 'tag',
      joinTable: { name: 'rel_book__tag' },
      otherEntity: tag,
      options: { onDelete: 'CASCADE' },
      otherRelationship: { options: { onUpdate: 'SET NULL' } },
    });
    const { joinColumn, inverseJoinColumn } = joinTable(book, tags);
    expect(joinColumn).toMatchObject({ onDelete: 'CASCADE' });
    expect(inverseJoinColumn).toMatchObject({ onUpdate: 'SET NULL' });
    expect(inverseJoinColumn).not.toHaveProperty('onDelete');
  });

  it('should leave the actions of a join table out when no relationship declares them', () => {
    const tag = entity({ ...region, entityClass: 'Tag', entityTableName: 'tag' });
    const tags = relationship({
      relationshipType: 'many-to-many',
      ownerSide: true,
      columnName: 'tag',
      joinTable: { name: 'rel_book__tag' },
      otherEntity: tag,
    });
    const { joinColumn, inverseJoinColumn } = joinTable(entity({ ...region, entityTableName: 'book' }), tags);
    for (const column of [joinColumn, inverseJoinColumn]) {
      expect(Object.keys(column)).not.toContain('onDelete');
      expect(Object.keys(column)).not.toContain('onUpdate');
    }
  });

  it('should be none for an entity without join column nor join table', () => {
    expect(constraintsMigration(region)).toBeUndefined();
  });

  it('should suffix the columns of a join table named the same, like TypeORM', () => {
    const person = entity({ ...region, entityClass: 'Person', entityTableName: 'person' });
    const people = relationship({
      relationshipType: 'many-to-many',
      ownerSide: true,
      relationshipFieldName: 'person',
      columnName: 'person',
      joinTable: { name: 'rel_person__person' },
      otherEntity: person,
    });
    person.relationships = [people];
    person.persistableRelationships = [people];
    const { tableName, joinColumn, inverseJoinColumn } = change(constraintsMigration(person), 'createJoinTable');
    expect([joinColumn.name, inverseJoinColumn.name]).toEqual(['person_id_1', 'person_id_2']);
    // The @JoinTable of the entity has the table and the columns of its migration.
    const entityJoinTable = joinTable(person, people);
    expect([entityJoinTable.name, entityJoinTable.joinColumn.name, entityJoinTable.inverseJoinColumn.name]).toEqual([
      tableName,
      joinColumn.name,
      inverseJoinColumn.name,
    ]);
  });

  it('should run after the migrations of the tables it references, the latest one', () => {
    const country = entity({
      entityClass: 'Country',
      entityTableName: 'country',
      changelogDate: '20231215172615',
      primaryKey,
      relationships: [
        relationship({ relationshipType: 'many-to-one', relationshipFieldName: 'owner', otherEntity: user }),
        relationship({ relationshipType: 'many-to-one', relationshipFieldName: 'region', otherEntity: region }),
        relationship({
          relationshipType: 'many-to-many',
          ownerSide: true,
          relationshipFieldName: 'gadgets',
          columnName: 'gadgets',
          joinTable: { name: 'rel_country__gadgets' },
          otherEntity: gadget,
        }),
      ],
    });
    const timestamp = changelogDateToTimestamp(country.changelogDate) + CONSTRAINTS_TIMESTAMP_OFFSET;
    expect(constraintsMigration(country)).toMatchObject({
      timestamp,
      className: `AddedEntityConstraintsCountry${timestamp}`,
      fileName: '20231215172615-AddedEntityConstraintsCountry',
      changes: [
        {
          addForeignKeyConstraint: {
            baseTableName: 'country',
            baseColumnNames: 'ownerId',
            referencedTableName: 'jhi_user',
            referencedColumnNames: 'id',
          },
        },
        {
          addForeignKeyConstraint: {
            baseTableName: 'country',
            baseColumnNames: 'regionId',
            referencedTableName: 'region',
            referencedColumnNames: 'id',
          },
        },
        {
          createJoinTable: {
            tableName: 'rel_country__gadgets',
            joinColumn: { name: 'country_id', type: 'Number', referencedTableName: 'country', referencedColumnNames: 'id' },
            inverseJoinColumn: { name: 'gadgets_id', type: 'uuid', referencedTableName: 'gadget', referencedColumnNames: 'id' },
          },
        },
      ],
      // The join tables, then the foreign keys of the table, each one known by its column.
      rollback: [
        { dropTable: { tableName: 'rel_country__gadgets' } },
        { dropForeignKeyConstraint: { baseTableName: 'country', baseColumnNames: 'ownerId' } },
        { dropForeignKeyConstraint: { baseTableName: 'country', baseColumnNames: 'regionId' } },
      ],
    });
  });

  it('should keep the timestamp of the entity, whatever the entities it references, after the tables of every entity', () => {
    const owner = relationship({ relationshipType: 'many-to-one', relationshipFieldName: 'owner', otherEntity: user });
    const later = entity({ ...gadget, changelogDate: '21001231235959' });
    const country = entity({ ...region, relationships: [owner] });
    const { timestamp } = constraintsMigration(country);
    expect(
      constraintsMigration(
        entity({
          ...region,
          relationships: [owner, relationship({ relationshipType: 'many-to-one', relationshipFieldName: 'later', otherEntity: later })],
        }),
      ).timestamp,
    ).toBe(timestamp);
    expect(timestamp).toBeGreaterThan(changelogDateToTimestamp(later.changelogDate));
    // TypeORM reads the timestamp of the last 13 digits of the class name.
    expect(String(timestamp)).toHaveLength(13);
    // Before the migrations of the developers, created after the entity.
    expect(timestamp).toBeLessThan(changelogDateToTimestamp(region.changelogDate) + MIGRATION_TIMESTAMP_OFFSET);
  });
});

describe('userAuthorityJoinTable', () => {
  it('should name the join table of the authorities like TypeORM names the one of @JoinTable()', () => {
    expect(userAuthorityJoinTable({ user, authority: { entityTableName: 'jhi_authority' } })).toMatchObject({
      name: 'jhi_user_authorities_jhi_authority',
      joinColumn: {
        name: 'jhiUserId',
        type: 'Number',
        referencedTableName: 'jhi_user',
        referencedColumnName: 'id',
        // The TypeScript of the column, in the migration CreateTables.
        code: "{ name: 'jhiUserId', type: Number, referencedTableName: 'jhi_user', referencedColumnName: 'id' }",
      },
      inverseJoinColumn: { name: 'jhiAuthorityName', type: 'String', referencedTableName: 'jhi_authority', referencedColumnName: 'name' },
    });
  });
});

describe('typescriptColumnType', () => {
  it('should give a JavaScript type as it is, a type of the database quoted', () => {
    expect(typescriptColumnType('Number')).toBe('Number');
    expect(typescriptColumnType('uuid')).toBe("'uuid'");
  });
});

describe('typeormCamelCase', () => {
  it('should name like the default naming strategy of TypeORM, keeping the case of the letters it does not join', () => {
    expect(typeormCamelCase('mainURL_id')).toBe('mainURLId');
    expect(typeormCamelCase('x2y_id')).toBe('x2yId');
    expect(typeormCamelCase('region_id')).toBe('regionId');
    expect(typeormCamelCase('jhi_user_id')).toBe('jhiUserId');
    expect(typeormCamelCase('Region_id')).toBe('regionId');
  });
});

describe('changelogDateToTimestamp', () => {
  it('gives the timestamp of a changelogDate, in UTC like JHipster', () => {
    expect(toTimestamp('20231215172515')).toBe(changelogDateToTimestamp('20231215172515'));
  });

  it('refuses a date of another format', () => {
    expect(() => toTimestamp('2023-12-15')).toThrow('The changelogDate 2023-12-15 is not a date of the yyyyMMddHHmmss format');
  });
});

describe('fakeDataMigration', () => {
  const application = { generateBuiltInUserEntity: true, generateBuiltInAuthorityEntity: true };
  /** An entity with fake values: each field gives the values of its list in turn, and its faker the first row it may draw. */
  const faked = properties => {
    const prepared = entity(properties);
    return { ...prepared, resetFakerSeed: () => undefined, faker: { number: { int: ({ min }) => min } } };
  };
  const fakeField = (properties, value = index => `${properties.fieldName} ${index}`) => {
    let index = 0;
    return field({
      fieldNameAsDatabaseColumn: properties.fieldName,
      nodejsFieldType: 'string',
      generateFakeData: () => value(index++),
      ...properties,
    });
  };
  const builtInUser = { ...user, builtInUser: true };
  const profile = faked({
    name: 'Profile',
    entityClass: 'Profile',
    entityTableName: 'profile',
    changelogDate: '20231215173015',
    primaryKey,
    fields: [fakeField({ fieldName: 'bio' })],
  });
  const author = faked({
    name: 'Author',
    entityClass: 'Author',
    entityTableName: 'author',
    changelogDate: '20231215172615',
    primaryKey,
    fields: [fakeField({ fieldName: 'id', id: true }), fakeField({ fieldName: 'name', fieldValidateRules: ['required'] })],
    relationships: [
      relationship({
        relationshipName: 'profile',
        relationshipFieldName: 'profile',
        relationshipType: 'one-to-one',
        ownerSide: true,
        columnRequired: true,
        otherEntity: profile,
      }),
      relationship({
        relationshipName: 'owner',
        relationshipFieldName: 'owner',
        relationshipType: 'many-to-one',
        columnRequired: true,
        otherEntity: builtInUser,
      }),
      relationship({ relationshipName: 'region', relationshipFieldName: 'region', relationshipType: 'many-to-one', otherEntity: region }),
    ],
  });

  it('loads 30 rows of the fields with the faker context, a generated number id left to the database', () => {
    const migration = fakeDataMigration(profile, application);

    expect(migration).toMatchObject({
      className: `FakeDataProfile${toTimestamp('20231215173015') + FAKE_DATA_TIMESTAMP_OFFSET}`,
      fileName: '20231215173015-FakeDataProfile',
      context: 'faker',
      changes: [
        { loadData: { tableName: 'profile', file: 'fake-data/20231215173015-profile.json', columns: [{ name: 'bio', type: 'String' }] } },
      ],
      rollback: [],
    });
    expect(migration.fakeData.file).toBe('fake-data/20231215173015-profile.json');
    expect(migration.fakeData.rows).toHaveLength(30);
    expect(migration.fakeData.rows[0]).toEqual({ bio: 'bio 0' });
    expect(jsonMigration(migration)).toMatchObject({ context: 'faker', checksum: expect.stringMatching(/^sha256:/) });
    expect(Object.keys(jsonMigration(migration))).not.toContain('fakeData');
  });

  it('gives the join column of a required relationship the number of the row it references, an optional one nothing', () => {
    const { changes, fakeData } = fakeDataMigration(author, application);

    expect(change({ changes }, 'loadData').columns).toEqual([
      { name: 'name', type: 'String' },
      { name: 'profileId', type: 'Number', referencedTableName: 'profile', referencedColumnNames: 'id' },
      { name: 'ownerId', type: 'Number', referencedTableName: 'jhi_user', referencedColumnNames: 'id' },
    ]);
    expect(fakeData.rows).toHaveLength(30);
    // A row of its own of a one-to-one relationship; one of the 2 users the application seeds, drawn past them.
    expect(fakeData.rows.map(row => row.profileId)).toEqual(Array.from({ length: 30 }, (_, index) => index + 1));
    expect(fakeData.rows.map(row => row.ownerId)).toEqual([1, 2, ...Array.from({ length: 28 }, () => 1)]);
    expect(fakeData.rows[0]).toEqual({ name: 'name 0', profileId: 1, ownerId: 1 });
  });

  it('runs after the fake data of the entities its rows reference, the latest one, one millisecond later a level', () => {
    const book = faked({
      name: 'Book',
      entityClass: 'Book',
      entityTableName: 'book',
      changelogDate: '20231215172515',
      primaryKey,
      fields: [fakeField({ fieldName: 'title' })],
      relationships: [
        relationship({
          relationshipName: 'author',
          relationshipFieldName: 'author',
          relationshipType: 'many-to-one',
          columnRequired: true,
          otherEntity: author,
        }),
      ],
    });
    const latest = toTimestamp(profile.changelogDate) + FAKE_DATA_TIMESTAMP_OFFSET;

    expect(fakeDataMigration(profile, application).timestamp).toBe(latest);
    expect(fakeDataMigration(author, application).timestamp).toBe(latest + 1);
    expect(fakeDataMigration(book, application)).toMatchObject({ timestamp: latest + 2, fileName: '20231215172515-FakeDataBook' });
    expect(latest + 2).toBeLessThan(toTimestamp(book.changelogDate) + CONSTRAINTS_TIMESTAMP_OFFSET);
  });

  it('runs after the fake data of an entity its rows reference that was created again, after its table', () => {
    // Profile removed and created again at its date: its table and its fake data among the migrations of the changes.
    const recreations = new Map([['Profile', profile.changelogDate]]);
    const recreated = fakeDataMigration(profile, application, profile.changelogDate, recreations);

    expect(recreated.timestamp).toBe(toTimestamp(profile.changelogDate) + MIGRATION_TIMESTAMP_OFFSET + 2);
    expect(fakeDataMigration(author, application, author.changelogDate, recreations)).toMatchObject({
      timestamp: recreated.timestamp + 1,
      fileName: '20231215172615-FakeDataAuthor',
    });
  });

  it('gives the id the database does not generate, and leaves out a row without a required value', () => {
    const tag = faked({
      name: 'Tag',
      entityClass: 'Tag',
      entityTableName: 'tag',
      changelogDate: '20231215172715',
      primaryKey: { name: 'id', typeUUID: true, autoGenerate: true },
      fields: [
        fakeField({ fieldName: 'id', id: true }, index => `uuid-${index}`),
        fakeField({ fieldName: 'label', fieldValidateRules: ['required'] }, index => (index === 1 ? undefined : `label ${index}`)),
        fakeField({ fieldName: 'note' }, () => undefined),
      ],
    });
    const { changes, fakeData } = fakeDataMigration(tag, application);

    expect(change({ changes }, 'loadData').columns.map(column => column.name)).toEqual(['id', 'label', 'note']);
    expect(fakeData.rows).toHaveLength(29);
    expect(fakeData.rows.slice(0, 2)).toEqual([
      { id: 'uuid-0', label: 'label 0' },
      { id: 'uuid-2', label: 'label 2' },
    ]);
  });

  it('is none with skipFakeData, of the application or of the entity, nor for rows referencing an entity without fake data', () => {
    expect(fakeDataMigration(profile, { ...application, skipFakeData: true })).toBeUndefined();
    expect(fakeDataMigration({ ...profile, skipFakeData: true }, application)).toBeUndefined();
    // The users of an identity provider are not seeded: no row for the required owner.
    expect(fakeDataMigration(author, { generateBuiltInUserEntity: true, generateBuiltInAuthorityEntity: false })).toBeUndefined();
    // An entity requiring itself: no row of it can be stored first.
    const node = faked({
      name: 'Node',
      entityClass: 'Node',
      entityTableName: 'node',
      changelogDate: '20231215172815',
      primaryKey,
      fields: [fakeField({ fieldName: 'name' })],
    });
    node.relationships = [
      relationship({
        relationshipName: 'parent',
        relationshipFieldName: 'parent',
        relationshipType: 'many-to-one',
        columnRequired: true,
        otherEntity: node,
      }),
    ];
    node.persistableRelationships = node.relationships;
    expect(fakeDataMigration(node, application)).toBeUndefined();
  });

  it('is one of the migrations of the creation of an entity, with the application only', () => {
    const changelog = { operation: 'create', changelogDate: profile.changelogDate };

    expect(changelogMigrations(changelog, profile, [profile], new Map(), application).nodejsFakeDataMigration.fileName).toBe(
      '20231215173015-FakeDataProfile',
    );
    expect(changelogMigrations(changelog, profile, [profile]).nodejsFakeDataMigration).toBeUndefined();
  });

  it('gives the fields added to an entity fake data for its rows, after the migrations of the update', () => {
    const pages = fakeField({ fieldName: 'pages' });
    const readingTime = fakeField({ fieldName: 'readingTime', nodejsColumnTransformer: 'duration' }, index =>
      index === 1 ? undefined : `PT${index}S`,
    );
    const changelogDate = '20240102000000';

    const migration = updatedFakeDataMigration({ entity: profile, changelogDate, addedFields: [pages, readingTime] }, application);

    expect(migration).toMatchObject({
      className: `FakeDataProfile${changelogDateToTimestamp(changelogDate) + MIGRATION_TIMESTAMP_OFFSET + 2}`,
      fileName: '20240102000000-FakeDataProfile',
      context: 'faker',
      changes: [
        {
          loadUpdateData: {
            tableName: 'profile',
            file: 'fake-data/20240102000000-profile.json',
            primaryKey: 'id',
            columns: [
              { name: 'pages', type: 'String' },
              { name: 'readingTime', type: 'String', valueType: 'duration' },
            ],
          },
        },
      ],
      rollback: [],
    });
    expect(migration.fakeData.rows).toHaveLength(30);
    // A row keeps its number: the one without a value of a field has the others.
    expect(migration.fakeData.rows.slice(0, 2)).toEqual([{ pages: 'pages 0', readingTime: 'PT0S' }, { pages: 'pages 1' }]);
  });

  it('gives the join columns an update makes required the rows of the other entity, each its own for a one-to-one', () => {
    const tag = {
      name: 'Tag',
      entityClass: 'Tag',
      entityTableName: 'tag',
      fields: [],
      persistableRelationships: [],
      primaryKey: { name: 'id' },
    };
    const authority = { builtInAuthority: true, entityTableName: 'jhi_authority', primaryKey: { name: 'id' } };
    const requiredRelationships = [
      { relationshipFieldName: 'tag', otherEntity: tag, columnRequired: true },
      { relationshipFieldName: 'role', otherEntity: authority, columnRequired: true, relationshipOneToOne: true },
    ];
    const migration = updatedFakeDataMigration(
      { entity: profile, changelogDate: '20240102000000', addedFields: [], requiredRelationships },
      { ...application, generateBuiltInUserEntity: true, generateBuiltInAuthorityEntity: true },
    );

    expect(migration.changes[0].loadUpdateData.columns).toEqual([
      { name: 'tagId', type: expect.any(String), referencedTableName: 'tag', referencedColumnNames: 'id' },
      { name: 'roleId', type: expect.any(String), referencedTableName: 'jhi_authority', referencedColumnNames: 'id' },
    ]);
    expect(migration.fakeData.rows.slice(0, 3)).toEqual([{ tagId: 1, roleId: 1 }, { tagId: 2, roleId: 2 }, { tagId: 3 }]);
  });

  it('gives no fake data to the fields added to an entity without fake data, nor without an added field', () => {
    const pages = fakeField({ fieldName: 'pages' });
    const changes = { entity: profile, changelogDate: '20240102000000', addedFields: [pages] };

    expect(updatedFakeDataMigration(changes, { ...application, skipFakeData: true })).toBeUndefined();
    expect(updatedFakeDataMigration({ ...changes, entity: { ...profile, skipFakeData: true } }, application)).toBeUndefined();
    expect(updatedFakeDataMigration({ ...changes, addedFields: [] }, application)).toBeUndefined();
  });
});

describe('jsonMigration', () => {
  it('gives the JSON of a migration: its schema, the version of its format, its class, what it does, its checksum, its changes and its rollback', () => {
    const migration = entityMigration(entity({ ...region, entityClass: 'Region' }));
    const json = jsonMigration(migration);
    expect(json).toEqual({
      $schema: './support/json-migration.schema.json',
      version: 1,
      name: migration.className,
      comment: 'Added the entity Region.',
      checksum: expect.stringMatching(/^sha256:[0-9a-f]{64}$/),
      changes: migration.changes,
      rollback: migration.rollback,
    });
    // The checksum of its content, in the order of its keys, without its schema and its checksum.
    const { $schema: _schema, checksum, ...content } = json;
    expect(Object.keys(content)).toEqual(['version', 'name', 'comment', 'changes', 'rollback']);
    expect(checksum).toBe(jsonMigrationChecksum(content));
    expect(jsonMigrationChecksum({ ...content, comment: 'Changed.' })).not.toBe(checksum);
    // Whatever the order of its keys, at every depth.
    const { version, name, comment, changes, rollback } = content;
    const reordered = changes.map(change =>
      Object.fromEntries(Object.entries(change).map(([key, value]) => [key, Object.fromEntries(Object.entries(value).reverse())])),
    );
    expect(jsonMigrationChecksum({ rollback, changes: reordered, comment, name, version })).toBe(checksum);
    expect(jsonMigrationChecksum({ ...content, changes: [...changes].reverse(), rollback: [...rollback, ...rollback] })).not.toBe(checksum);
  });
});

describe('migrationOfFile', () => {
  it('gives the class of a TypeScript migration by its file, named by the date of its changelog, its timestamp by its kind', () => {
    const timestamp = changelogDateToTimestamp('20231215172515');
    expect(migrationOfFile('20231215172515-AddedEntityCustomer')).toEqual({
      fileName: '20231215172515-AddedEntityCustomer',
      className: `AddedEntityCustomer${timestamp}`,
    });
    expect(migrationOfFile('20231215172515-AddedEntityConstraintsCustomer').className).toBe(
      `AddedEntityConstraintsCustomer${timestamp + CONSTRAINTS_TIMESTAMP_OFFSET}`,
    );
    expect(migrationOfFile('20231215172515-UpdatedEntityConstraintsCustomer').className).toBe(
      `UpdatedEntityConstraintsCustomer${timestamp + MIGRATION_TIMESTAMP_OFFSET + 1}`,
    );
  });

  it('gives the class of a migration by its file named up to 0.0.2 of the blueprint, the timestamp at the end of its name', () => {
    expect(migrationOfFile('7703274738000-UpdatedEntityCustomer')).toEqual({
      fileName: '7703274738000-UpdatedEntityCustomer',
      className: 'UpdatedEntityCustomer7703274738000',
    });
  });
});

describe('the migrations of an update changelog', () => {
  const status = field({ fieldName: 'status', fieldNameAsDatabaseColumn: 'status', fieldType: 'String', nodejsFieldType: 'string' });
  const country = relationship({
    relationshipType: 'many-to-one',
    relationshipName: 'country',
    relationshipFieldName: 'country',
    otherEntity: region,
  });
  const gadgets = relationship({
    relationshipType: 'many-to-many',
    ownerSide: true,
    relationshipName: 'gadgets',
    relationshipFieldName: 'gadgets',
    columnName: 'gadgets',
    joinTable: { name: 'rel_shop__gadgets' },
    otherEntity: gadget,
  });
  const shop = entity({ entityClass: 'Shop', entityTableName: 'shop', primaryKey, fields: [status], relationships: [country, gadgets] });
  // The entity before the changelog, as the changelog records it.
  const previousEntity = {
    fields: [
      { fieldName: 'legacy', columnName: 'legacy', fieldType: 'String' },
      { fieldName: 'photo', columnName: 'photo', fieldType: 'byte[]', fieldTypeBlobContent: 'image' },
      // The content type field of the blob, as JHipster gives it with the blob.
      { fieldName: 'photoContentType', columnName: 'photo_content_type', fieldType: 'String', contentTypeOf: 'photo' },
      { fieldName: 'notes', columnName: 'notes', fieldType: 'byte[]', fieldTypeBlobContent: 'text' },
    ],
    relationships: [
      { relationshipName: 'owner', relationshipType: 'many-to-one', otherEntityName: 'region', ownerSide: true },
      {
        relationshipName: 'gifts',
        relationshipType: 'many-to-many',
        otherEntityName: 'gadget',
        ownerSide: true,
        joinTable: { name: 'rel_shop__gifts' },
      },
      { relationshipName: 'buyers', relationshipType: 'one-to-many', otherEntityName: 'region', ownerSide: false },
      { relationshipName: 'country', relationshipType: 'one-to-one', otherEntityName: 'region', ownerSide: true },
    ],
  };
  const changelog = {
    operation: 'update',
    previousEntity,
    addedFields: ['status'],
    removedFields: ['legacy', 'photo', 'photoContentType', 'notes'],
    addedRelationships: ['gadgets'],
    removedRelationships: ['owner', 'gifts', 'buyers'],
    recreatedRelationships: ['country'],
  };
  const changelogDate = '20231215172515';
  const timestamp = changelogDateToTimestamp(changelogDate) + MIGRATION_TIMESTAMP_OFFSET;
  const changes = { entity: shop, changelogDate, ...changelogChanges(changelog, shop, [region, gadget]) };

  it('adds the columns of the added fields, and drops the ones of the removed fields, the content type of a binary blob one of them', () => {
    const migration = updatedEntityMigration(changes);
    expect(migration).toMatchObject({
      className: `UpdatedEntityShop${timestamp}`,
      fileName: '20231215172515-UpdatedEntityShop',
      changes: [
        { addColumn: { tableName: 'shop', columns: [{ name: 'status', type: 'String' }] } },
        {
          dropColumn: {
            tableName: 'shop',
            columns: [{ name: 'legacy' }, { name: 'photo' }, { name: 'photo_content_type' }, { name: 'notes' }],
          },
        },
      ],
      // The columns of the removed fields not restored.
      rollback: [{ dropColumn: { tableName: 'shop', columns: [{ name: 'status' }] } }],
    });
  });

  it('recreates a relationship changed in its type, and adds and drops the join columns and the join tables', () => {
    const migration = updatedConstraintsMigration(changes);
    expect(migration).toMatchObject({
      className: `UpdatedEntityConstraintsShop${timestamp + 1}`,
      fileName: '20231215172515-UpdatedEntityConstraintsShop',
      changes: [
        { dropTable: { tableName: 'rel_shop__gifts' } },
        // The join column of the one-to-one relationship before, named by the primary key of its other entity.
        { dropColumn: { tableName: 'shop', columns: [{ name: 'ownerId' }, { name: 'countryId' }] } },
        { addColumn: { tableName: 'shop', columns: [{ name: 'countryId', type: 'Number' }] } },
        {
          addForeignKeyConstraint: {
            baseTableName: 'shop',
            baseColumnNames: 'countryId',
            referencedTableName: 'region',
            referencedColumnNames: 'id',
          },
        },
        { createJoinTable: expect.objectContaining({ tableName: 'rel_shop__gadgets' }) },
      ],
      rollback: [
        { dropTable: { tableName: 'rel_shop__gadgets' } },
        { dropColumn: { tableName: 'shop', columns: [{ name: 'countryId' }] } },
      ],
    });
  });

  it('names the join column of a relationship with an entity removed by the primary key id', () => {
    const { removedRelationships } = changelogChanges(
      {
        ...changelog,
        previousEntity: {
          fields: [],
          relationships: [{ relationshipName: 'Seller', relationshipType: 'many-to-one', otherEntityName: 'vendor', ownerSide: true }],
        },
        removedRelationships: ['Seller'],
        recreatedRelationships: [],
      },
      shop,
      [region, gadget],
    );
    expect(updatedConstraintsMigration({ entity: shop, changelogDate, addedRelationships: [], removedRelationships }).changes).toEqual([
      { dropColumn: { tableName: 'shop', columns: [{ name: 'sellerId' }] } },
    ]);
  });

  it('gives the migrations of the update, after the constraints of every entity', () => {
    const migrations = changelogMigrations({ ...changelog, changelogDate }, shop, [region, gadget]);
    expect(migrations).toEqual({
      nodejsUpdatedMigration: expect.objectContaining({ className: `UpdatedEntityShop${timestamp}` }),
      nodejsUpdatedConstraintsMigration: expect.objectContaining({ className: `UpdatedEntityConstraintsShop${timestamp + 1}` }),
    });
  });

  it('drops the columns of the removed fields only, without adding one', () => {
    const migration = updatedEntityMigration({ ...changes, addedFields: [] });
    expect(migration).toMatchObject({
      changes: [
        {
          dropColumn: {
            tableName: 'shop',
            columns: [{ name: 'legacy' }, { name: 'photo' }, { name: 'photo_content_type' }, { name: 'notes' }],
          },
        },
      ],
      rollback: [],
    });
  });

  it('gives no migration without a change of a column, a join column or a join table', () => {
    const none = { entity: shop, changelogDate, addedFields: [], removedFields: [], addedRelationships: [], removedRelationships: [] };
    expect(updatedEntityMigration(none)).toBeUndefined();
    expect(updatedConstraintsMigration(none)).toBeUndefined();
  });
});

describe('entityRecreations', () => {
  it('gives the date of the last creation of each entity following a removal of it', () => {
    const changelog = (operation, entityName, changelogDate) => ({ operation, entityName, changelogDate });
    expect(
      entityRecreations([
        changelog('create', 'Shop', '20240101000000'),
        changelog('create', 'Region', '20240101000001'),
        changelog('remove', 'Shop', '20240102000000'),
        changelog('create', 'Shop', '20240103000000'),
        changelog('update', 'Region', '20240103000001'),
        changelog('remove', 'Shop', '20240104000000'),
        changelog('create', 'Shop', '20240105000000'),
      ]),
    ).toEqual(new Map([['Shop', '20240105000000']]));
  });
});

describe('changelogMigrations', () => {
  it('gives the migrations of a creation at the date of its changelog: the table, then the constraints', () => {
    const timestamp = changelogDateToTimestamp('20240101000000');
    const shop = entity({
      entityClass: 'Shop',
      entityTableName: 'shop',
      primaryKey,
      relationships: [relationship({ relationshipType: 'many-to-one', relationshipFieldName: 'region', otherEntity: region })],
    });
    expect(changelogMigrations({ operation: 'create', changelogDate: '20240101000000' }, shop, [region])).toEqual({
      nodejsMigration: expect.objectContaining({ className: `AddedEntityShop${timestamp}` }),
      nodejsConstraintsMigration: expect.objectContaining({
        className: `AddedEntityConstraintsShop${timestamp + CONSTRAINTS_TIMESTAMP_OFFSET}`,
      }),
    });
  });

  it('gives the migrations of an entity created again after the one dropping it, its constraints after the tables they reference', () => {
    const shop = entity({
      name: 'Shop',
      entityClass: 'Shop',
      entityTableName: 'shop',
      primaryKey,
      relationships: [relationship({ relationshipType: 'many-to-one', relationshipFieldName: 'region', otherEntity: region })],
    });
    // Region created again after Shop, in the same generation: the constraints of Shop run after its table.
    const recreations = new Map([
      ['Shop', '20240103000000'],
      ['Region', '20240103000001'],
    ]);
    const migrations = changelogMigrations({ operation: 'create', changelogDate: '20240103000000' }, shop, [region], recreations);
    expect(migrations.nodejsMigration).toMatchObject({
      timestamp: changelogDateToTimestamp('20240103000000') + MIGRATION_TIMESTAMP_OFFSET,
      fileName: '20240103000000-AddedEntityShop',
    });
    expect(migrations.nodejsConstraintsMigration).toMatchObject({
      timestamp: changelogDateToTimestamp('20240103000001') + MIGRATION_TIMESTAMP_OFFSET + 1,
      fileName: '20240103000000-AddedEntityConstraintsShop',
    });
    // An entity not created again keeps the timing of a creation.
    expect(changelogMigrations({ operation: 'create', changelogDate: '20240103000000' }, shop, [region], new Map())).toMatchObject({
      nodejsMigration: { timestamp: changelogDateToTimestamp('20240103000000') },
      nodejsConstraintsMigration: { timestamp: changelogDateToTimestamp('20240103000000') + CONSTRAINTS_TIMESTAMP_OFFSET },
    });
  });

  it('gives the migration of a removal after the updates of its generation: its join tables, then its table', () => {
    const timestamp = changelogDateToTimestamp('20240101000000') + MIGRATION_TIMESTAMP_OFFSET;
    const previousEntity = {
      entityTableName: 'store',
      fields: [],
      relationships: [
        { relationshipName: 'owner', relationshipType: 'many-to-one', otherEntityName: 'region', ownerSide: true },
        { relationshipName: 'products', relationshipType: 'many-to-many', ownerSide: true, joinTable: { name: 'rel_store__products' } },
        { relationshipName: 'sellers', relationshipType: 'many-to-many', ownerSide: false },
      ],
    };
    expect(
      changelogMigrations({ operation: 'remove', entityName: 'store', changelogDate: '20240101000000', previousEntity }, undefined, [
        region,
      ]),
    ).toEqual({
      nodejsRemovedMigration: {
        timestamp,
        className: `RemovedEntityStore${timestamp}`,
        fileName: '20240101000000-RemovedEntityStore',
        comment: 'Removed the entity store: its join tables and its table dropped, not restored on the rollback, nor their values.',
        entityName: 'store',
        tableName: 'store',
        joinTables: ['rel_store__products'],
        changes: [{ dropTable: { tableName: 'rel_store__products' } }, { dropTable: { tableName: 'store' } }],
        rollback: [],
      },
    });
  });
});

describe('the required fields an update adds', () => {
  const field = (fieldName, fieldType, options = {}) => ({
    fieldName,
    fieldNameAsDatabaseColumn: fieldName,
    fieldType,
    nodejsFieldType: 'string',
    fieldValidationRequired: true,
    ...options,
  });
  const entity = { name: 'Patient', entityClass: 'Patient', entityTableName: 'patient', relationships: [] };
  const changelogDate = '20231215172515';
  const timestamp = changelogDateToTimestamp(changelogDate) + MIGRATION_TIMESTAMP_OFFSET;
  const phone = field('phone', 'String');
  const level = field('level', 'Integer', { fieldTypeNumeric: true, options: { defaultValue: '3' } });
  const active = field('active', 'Boolean', { fieldTypeBoolean: true, defaultValue: 'true' });
  const stay = field('stay', 'Duration', { nodejsColumnType: 'bigint', nodejsColumnTransformer: 'duration', defaultValue: 'PT2H' });
  const since = field('since', 'Instant', { nodejsFieldType: 'Date', defaultValueComputed: 'CURRENT_TIMESTAMP' });
  const note = field('note', 'String', { fieldValidationRequired: false });

  it('adds their columns nullable, with their default value for the rows of the table', () => {
    const { changes } = updatedEntityMigration({
      entity,
      changelogDate,
      addedFields: [phone, level, active, stay, since, note],
      removedFields: [],
    });
    expect(changes).toEqual([
      {
        addColumn: {
          tableName: 'patient',
          columns: [
            { name: 'phone', type: 'String' },
            { name: 'level', type: 'String', value: 3 },
            { name: 'active', type: 'String', value: true },
            { name: 'stay', type: 'bigint', value: 'PT2H', valueType: 'duration' },
            { name: 'since', type: 'Date', valueComputed: 'CURRENT_TIMESTAMP' },
            { name: 'note', type: 'String' },
          ],
        },
      },
    ]);
  });

  it('gives a duration by its nanoseconds in every form Duration.parse of Java reads, and one already in nanoseconds as it is', () => {
    const columnOf = defaultValue => {
      const [{ addColumn }] = updatedEntityMigration({
        entity,
        changelogDate,
        addedFields: [{ ...stay, defaultValue }],
        removedFields: [],
      }).changes;
      return addColumn.columns[0];
    };
    for (const value of ['-PT2H', '+PT2H', 'pt2h']) {
      expect(columnOf(value)).toEqual({ name: 'stay', type: 'bigint', value, valueType: 'duration' });
    }
    expect(columnOf('7200000000000')).toEqual({ name: 'stay', type: 'bigint', value: '7200000000000' });
  });

  it('adds their not null constraints in a migration of its own, after the fake data and with room for one filling the rows', () => {
    expect(updatedRequiredFieldsMigration({ entity, changelogDate, addedFields: [phone, level, note] })).toMatchObject({
      className: `UpdatedEntityRequiredFieldsPatient${timestamp + 500}`,
      fileName: '20231215172515-UpdatedEntityRequiredFieldsPatient',
      // The one without a default value.
      columnsToFill: ['phone'],
      changes: [{ addNotNullConstraint: { tableName: 'patient', columns: [{ name: 'phone' }, { name: 'level' }] } }],
      rollback: [],
    });
    expect(updatedRequiredFieldsMigration({ entity, changelogDate, addedFields: [note] })).toBeUndefined();
    const requiredRelationships = [{ relationshipFieldName: 'doctor', otherEntity: { primaryKey: { name: 'id' } } }];
    expect(updatedRequiredFieldsMigration({ entity, changelogDate, addedFields: [level], requiredRelationships })).toMatchObject({
      columnsToFill: ['doctorId'],
      changes: [{ addNotNullConstraint: { tableName: 'patient', columns: [{ name: 'level' }, { name: 'doctorId' }] } }],
    });
    expect(migrationOfFile('20231215172515-UpdatedEntityRequiredFieldsPatient').className).toBe(
      `UpdatedEntityRequiredFieldsPatient${timestamp + 500}`,
    );
  });

  it('fills and requires a join column after it is added, when it waits for the entity created again it references', () => {
    const doctor = { name: 'Doctor', entityTableName: 'doctor', primaryKey: { name: 'id' }, fields: [], persistableRelationships: [] };
    const relationship = {
      relationshipName: 'doctor',
      relationshipFieldName: 'doctor',
      relationshipType: 'many-to-one',
      otherEntity: doctor,
      columnRequired: true,
    };
    const patient = {
      ...entity,
      primaryKey,
      fields: [],
      relationships: [relationship],
      persistableRelationships: [relationship],
      resetFakerSeed: () => {},
    };
    const migrationsOf = recreations =>
      Object.values(
        changelogMigrations(
          {
            operation: 'update',
            changelogDate,
            entityName: 'Patient',
            previousEntity: { fields: [], relationships: [] },
            addedFields: [],
            removedFields: [],
            addedRelationships: ['doctor'],
            removedRelationships: [],
            recreatedRelationships: [],
          },
          patient,
          [patient, doctor],
          recreations,
          { databaseTypeSql: true },
        ),
      )
        .filter(Boolean)
        .map(migration => migration.timestamp);

    expect(migrationsOf(new Map())).toEqual([timestamp + 1, timestamp + 2, timestamp + 500]);
    const recreated = changelogDateToTimestamp('20240103000000') + MIGRATION_TIMESTAMP_OFFSET;
    expect(migrationsOf(new Map([['Doctor', '20240103000000']]))).toEqual([recreated + 1, recreated + 300, recreated + 500]);
  });
});

describe('the changes of an update changelog', () => {
  const relationship = (relationshipName, columnRequired, others = {}) => ({
    relationshipName,
    relationshipType: 'many-to-one',
    ownerSide: true,
    columnRequired,
    ...others,
  });

  it('tells the relationships whose join column becomes required, and the ones no longer required', () => {
    const entity = {
      fields: [],
      relationships: [
        relationship('added', true),
        relationship('optional', undefined),
        relationship('tags', true, { relationshipType: 'many-to-many' }),
        relationship('made', true),
        relationship('kept', true, { onDelete: 'CASCADE' }),
        relationship('released', undefined),
      ],
    };
    const { requiredRelationships, optionalRelationships } = changelogChanges(
      {
        addedFields: [],
        removedFields: [],
        addedRelationships: ['added', 'optional', 'tags'],
        removedRelationships: [],
        recreatedRelationships: [],
        optionsChangedRelationships: ['made', 'kept', 'released'],
        previousEntity: {
          fields: [],
          relationships: [relationship('made', undefined), relationship('kept', true), relationship('released', true)],
        },
      },
      entity,
      [],
    );
    expect(requiredRelationships.map(({ relationshipName }) => relationshipName)).toEqual(['added', 'made']);
    expect(optionalRelationships.map(({ relationshipName }) => relationshipName)).toEqual(['released']);
  });

  it('leaves out of the changed fields the ones changed in their default value only', () => {
    const paidAt = { fieldName: 'paidAt', fieldType: 'Instant' };
    const code = { fieldName: 'code', fieldType: 'String' };
    expect(
      changedColumnFields({
        changedFields: ['paidAt', 'code'],
        previousEntity: { fields: [paidAt, code] },
        entity: {
          fields: [
            { ...paidAt, defaultValueComputed: 'now()' },
            { ...code, columnRequired: true, defaultValue: 'A' },
          ],
        },
      }),
    ).toEqual(['code']);
    expect(changedColumnFields({})).toEqual([]);
  });
});
