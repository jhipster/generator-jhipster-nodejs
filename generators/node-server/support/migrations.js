// @ts-check
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

import { apiFakeValue, apiValue } from './api-fake-data.js';
import { bigDecimalPrecision } from './columns.js';

/**
 * The migrations of the SQL databases, like the Liquibase changelogs of JHipster Spring Boot: the tables of the built-in
 * users (CreateTables), then for each entity the migration adding its table and the one adding its constraints (its
 * foreign keys and its join tables). The tables and the columns are the ones TypeORM maps the entities to, with their
 * names, so a database created by a former version of the application (its schema synchronized from the entities) keeps
 * its schema.
 *
 * TypeORM runs the migrations in the order of the timestamp of the last 13 digits of their class name: the sections of
 * the master.xml of Liquibase are ranges of timestamps. The changelogs of the tables are the migrations of the tables at
 * the timestamp of the changelogDate of their entity, the changelogs of the constraints the ones of the constraints at
 * that timestamp plus CONSTRAINTS_TIMESTAMP_OFFSET, and the changelogs of the developers, at the end of master.xml, the
 * migrations the typeorm:migration scripts create at their time plus MIGRATION_TIMESTAMP_OFFSET.
 *
 * Like the incremental changelogs of Liquibase, the migrations of an entity are the ones of its changelogs JHipster records
 * (jhipster:base-application:database-changelogs, the changelog objects of the .yo-rc.json): its creation, AddedEntity
 * and AddedEntityConstraints, then each update at the date of its changelog plus MIGRATION_TIMESTAMP_OFFSET (after the
 * constraints, like the incremental changelogs at the end of master.xml): UpdatedEntity adds the columns of the added
 * fields and drops the ones of the removed fields, then UpdatedEntityConstraints, 1 ms after, adds and drops the join
 * columns, their foreign keys and the join tables of the relationships. An entity created again after its removal has its
 * table among the migrations of the changes too, after the one dropping it, and the constraints referencing it after it
 * (entityRecreations). A migration is written once, by the generation recording its changelog.
 */

/**
 * The offset of the timestamps of the constraints migrations, after the ones of every table: the timestamp of the
 * constraints of an entity is the one of its table plus 3000000000000 (4702121677000 for 1702121677000), so its name, like
 * the constraints changelog of Liquibase named by the changelogDate of the entity, never changes, whatever the entities it
 * references. The tables of the entities created up to 95 years after the first one stay before every constraints migration.
 */
export const CONSTRAINTS_TIMESTAMP_OFFSET = 3 * 10 ** 12;

/**
 * The offset of the timestamps of the migrations of the developers, created by the typeorm:migration scripts: their time
 * plus 6000000000000, after the constraints migrations of every entity created before, like the changelogs added at the
 * end of the master.xml of Liquibase; within 13 digits until 2096.
 */
export const MIGRATION_TIMESTAMP_OFFSET = 6 * 10 ** 12;

/**
 * The offset of the timestamps of the fake data migrations: the timestamp of the table of the entity, or of the latest
 * entity its rows reference, plus 1500000000000, after the tables of the entities created up to 47 years later and before
 * the constraints migrations.
 */
export const FAKE_DATA_TIMESTAMP_OFFSET = 1.5 * 10 ** 12;

/** The context of the fake data migrations: the application runs them when its database.contexts has it (the dev profile). */
export const FAKE_DATA_CONTEXT = 'faker';

/** The number of rows of the fake data of an entity: more than a page of the client (20), its pagination shown. */
export const FAKE_DATA_ROWS = 30;

/** The JavaScript timestamp (milliseconds, UTC) of a changelogDate of JHipster (yyyyMMddHHmmss). */
export const changelogDateToTimestamp = changelogDate => {
  const [, year, month, day, hours, minutes, seconds] = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(changelogDate) ?? [];
  if (!year) {
    throw new Error(`The changelogDate ${changelogDate} is not a date of the yyyyMMddHHmmss format`);
  }
  return Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hours), Number(minutes), Number(seconds));
};

/**
 * The offset of the timestamp of each kind of migration from the one of the date of its changelog: the constraints after
 * the tables of every entity, the updates and the removals after the constraints, the relationships of an update after its
 * fields.
 */
const migrationTimestampOffsets = {
  FakeData: FAKE_DATA_TIMESTAMP_OFFSET,
  AddedEntityConstraints: CONSTRAINTS_TIMESTAMP_OFFSET,
  AddedEntity: 0,
  // The required columns an update adds, once the rows have a value: after its fake data, the timestamps between the two left
  // to a migration of the developer filling the rows.
  UpdatedEntityRequiredFields: MIGRATION_TIMESTAMP_OFFSET + 500,
  UpdatedEntityConstraints: MIGRATION_TIMESTAMP_OFFSET + 1,
  UpdatedEntity: MIGRATION_TIMESTAMP_OFFSET,
  RemovedEntity: MIGRATION_TIMESTAMP_OFFSET,
};

/**
 * The class and the file of a migration of an entity, by its kind and the date of its changelog: its class ends with its
 * timestamp, the order TypeORM runs it in, and its file starts with the date of its changelog, so the files of the
 * migrations, and their imports sorted by path, are in the order of the changelogs, the ones of a new changelog after the
 * others.
 */
const migrationName = (kind, entityClass, changelogDate, { runDate = changelogDate, offset = migrationTimestampOffsets[kind] } = {}) => {
  const timestamp = changelogDateToTimestamp(runDate) + offset;
  return {
    timestamp,
    className: `${kind}${entityClass}${timestamp}`,
    fileName: `${changelogDate}-${kind}${entityClass}`,
  };
};

/**
 * The dates of the entities created again after their removal, by their name: the date of the last creation of each one
 * that follows a removal of it. Its table is created after the migration dropping it, among the migrations of the changes
 * (MIGRATION_TIMESTAMP_OFFSET), and so are the constraints referencing it, which run after it.
 * @param {{ operation: string, entityName: string, changelogDate: string }[]} changelogs the changelogs, sorted by date
 * @returns {Map<string, string>}
 */
export const entityRecreations = changelogs => {
  const removed = new Set();
  const recreations = new Map();
  for (const { operation, entityName, changelogDate } of changelogs) {
    if (operation === 'remove') {
      removed.add(entityName);
    } else if (operation === 'create' && removed.has(entityName)) {
      recreations.set(entityName, changelogDate);
    }
  }
  return recreations;
};

/**
 * The timing of a migration of constraints referencing the tables of entities created again (entityRecreations): after the
 * last of those tables, among the migrations of the changes, its date the latest of its changelog and of their creations.
 * None when it references none, the migration keeping the timing of its kind.
 * @param {string} changelogDate the date of the changelog of the migration
 * @param {string[]} entityNames the entities the constraints reference
 * @param {Map<string, string>} recreations the entities created again (entityRecreations)
 */
const afterRecreations = (changelogDate, entityNames, recreations) => {
  const dates = entityNames.map(name => recreations.get(name)).filter(date => date !== undefined);
  if (dates.length === 0) return {};
  return { runDate: [changelogDate, ...dates].sort().at(-1), offset: MIGRATION_TIMESTAMP_OFFSET + 1 };
};

/** The names of the entities the join columns and the join tables of relationships reference. */
const referencedEntityNames = relationships =>
  relationships
    .filter(relationship => hasJoinColumn(relationship) || hasJoinTable(relationship))
    .map(({ otherEntity }) => otherEntity.name);

/**
 * The version of the format of the JSON migrations the generated application reads (src/migrations/support/json-migration.ts):
 * a migration is written once, so the application reads every version ever written.
 */
export const JSON_MIGRATION_VERSION = 1;

/** The type of a column whose @Column decorator has none: the JavaScript type of its property, by its name. */
const typeOfFieldType = {
  string: 'String',
  number: 'Number',
  boolean: 'Boolean',
  Date: 'Date',
};

/** A string literal of TypeScript. */
const literal = value => `'${String(value).replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;

/** The JavaScript types of the columns, by their name; any other type is one of the database. */
const JAVASCRIPT_COLUMN_TYPES = new Set(['String', 'Number', 'Boolean', 'Date']);

/**
 * The TypeScript of the type of a migration column, for the migration of the built-in users (CreateTables): a JavaScript
 * type as it is, a type of the database quoted.
 */
export const typescriptColumnType = type => (JAVASCRIPT_COLUMN_TYPES.has(type) ? type : literal(type));

/**
 * The type of the migration column of a primary key: a uuid, a String (the varchar of a String field), else a number. The
 * built-in User keeps its generated number with the String id of OAuth2, like its entity.
 */
const primaryKeyType = ({ primaryKey, builtInUser }) =>
  primaryKey.typeUUID ? 'uuid' : primaryKey.typeString && !builtInUser ? 'String' : 'Number';

/**
 * The migration column of the primary key of an entity, like its @PrimaryGeneratedColumn, or its @PrimaryColumn for a
 * String, whose UUID the entity generates, and for an id the client gives.
 */
export const primaryKeyColumn = entity => {
  const type = primaryKeyType(entity);
  return {
    name: entity.primaryKey.name,
    type,
    primary: true,
    ...(type === 'String' || (!entity.primaryKey.autoGenerate && !entity.builtInUser)
      ? {}
      : { generated: entity.primaryKey.typeUUID ? 'uuid' : 'increment' }),
  };
};

/** The migration column referencing the primary key of an entity: a join column, or a column of a join table. */
const referenceColumn = (name, entity) => ({
  name,
  type: primaryKeyType(entity),
});

/**
 * The migration column of a field, like the @Column decorator of the entity. The content type of a blob is a field of its
 * own, like the Liquibase changelogs of JHipster write it.
 */
export const fieldColumn = field => {
  const { fieldValidationRequired: required, fieldValidationUnique: unique, fieldValidationMaxlength: maxlength } = field;
  const nullable = !required;
  const type = field.nodejsColumnType ?? typeOfFieldType[field.nodejsFieldType] ?? 'String';
  const column = { name: field.fieldNameAsDatabaseColumn, type, nullable, unique };
  if (field.fieldIsEnum) {
    // The values of the TypeScript enum of the field, the ones of the enum column of the databases having one (MySQL).
    column.enum = field.enumValues.map(({ name }) => name);
  } else if (field.fieldType === 'BigDecimal') {
    Object.assign(column, bigDecimalPrecision);
  } else if (!['Instant', 'ZonedDateTime', 'LocalDate'].includes(field.fieldType) && maxlength && !field.defaultMaxlength) {
    // The max length the field declares, not the default one of JHipster.
    column.length = field.fieldValidateRulesMaxlength;
  }
  return column;
};

/**
 * The columns of the UUIDs a client gives, stored as it gave them by the former versions of the application: the UUID
 * fields, and the id of an entity whose client gives it. The migration LowerCaseUuids puts them in lower case; the columns
 * referencing an id are the ones of the foreign keys of the database.
 * @returns {{ table: string, column: string, unique: boolean }[]}
 */
export const givenUuidColumns = entities =>
  entities.flatMap(({ entityTableName: table, primaryKey, fields }) => [
    ...(primaryKey?.typeUUID && !primaryKey.autoGenerate ? [{ table, column: primaryKey.name, unique: true }] : []),
    ...fields
      .filter(field => field.fieldType === 'UUID' && !field.id && !field.transient)
      .map(field => ({ table, column: field.fieldNameAsDatabaseColumn, unique: Boolean(field.fieldValidationUnique) })),
  ]);

/**
 * The camelCase of the default naming strategy of TypeORM, the names it gives the join columns and the columns of the join
 * tables: unlike the one of lodash, it keeps the case of the letters it does not join (mainURL_id is mainURLId).
 */
export const typeormCamelCase = text =>
  text.replaceAll(/^([A-Z])|[\s\-_](\w)/g, (_match, first, next) => (next ? next.toUpperCase() : first.toLowerCase()));

/** The join column of a relationship, named like TypeORM names it (the relationship and the primary key of the other entity). */
const joinColumnName = relationship =>
  typeormCamelCase(`${relationship.relationshipFieldName}_${relationship.otherEntity.primaryKey.name}`);

/**
 * The relationships of an entity with a join column, the persistableRelationships of JHipster but the many-to-many ones:
 * the many-to-one ones, and the one-to-one ones on their owner side.
 */
const joinColumnRelationships = entity => entity.persistableRelationships.filter(relationship => !relationship.relationshipManyToMany);

/**
 * The names of the columns of a join table, like TypeORM names the ones of a @JoinTable: the same names, like the ones of a
 * many-to-many relationship of an entity with itself named like its table, suffixed by _1 and _2.
 */
const junctionColumnNames = (joinColumnName, inverseJoinColumnName) =>
  joinColumnName === inverseJoinColumnName
    ? [`${joinColumnName}_1`, `${inverseJoinColumnName}_2`]
    : [joinColumnName, inverseJoinColumnName];

/** The relationships of an entity with a join table, the many-to-many ones on their owner side (shouldWriteJoinTable of JHipster). */
const joinTableRelationships = entity => entity.relationships.filter(relationship => relationship.shouldWriteJoinTable);

/** A column of a join table, with its TypeScript in the migration of the built-in users (CreateTables). */
const joinColumnWithCode = column => {
  const { name, type, referencedTableName, referencedColumnName, onDelete, onUpdate } = column;
  const code = [
    `name: ${literal(name)}`,
    `type: ${typescriptColumnType(type)}`,
    `referencedTableName: ${literal(referencedTableName)}`,
    `referencedColumnName: ${literal(referencedColumnName)}`,
    onDelete && `onDelete: ${literal(onDelete)}`,
    onUpdate && `onUpdate: ${literal(onUpdate)}`,
  ]
    .filter(Boolean)
    .join(', ');
  return { ...column, code: `{ ${code} }` };
};

/**
 * The join table of a many-to-many relationship on its owner side, the one of its @JoinTable and of its constraints
 * migration: the joinTable of JHipster, its columns named by the table of the entity and the relationship.
 */
export const joinTable = (entity, relationship) => {
  const [joinColumnName, inverseJoinColumnName] = junctionColumnNames(`${entity.entityTableName}_id`, `${relationship.columnName}_id`);
  return {
    name: relationship.joinTable.name,
    joinColumn: {
      ...referenceColumn(joinColumnName, entity),
      referencedTableName: entity.entityTableName,
      referencedColumnName: entity.primaryKey.name,
      ...foreignKeyActions(relationship),
    },
    // Like the changelog of Liquibase, the foreign key of the other side has the actions of the other relationship.
    inverseJoinColumn: {
      ...referenceColumn(inverseJoinColumnName, relationship.otherEntity),
      referencedTableName: relationship.otherEntity.entityTableName,
      referencedColumnName: relationship.otherEntity.primaryKey.name,
      ...foreignKeyActions(relationship.otherRelationship ?? {}),
    },
  };
};

/**
 * A column of a JSON migration, with the names of the column of a Liquibase changelog: its name, its type (a JavaScript type
 * by its name, else one of the database, like the @Column decorator), its length, precision, scale and enum, autoIncrement
 * for a generated number, generated for a generated uuid, and its constraints, primaryKey, unique, and nullable false
 * (a column is nullable unless it says otherwise, like in Liquibase).
 * @param {Record<string, any>} column the column of the migration: its options of the @Column decorator
 */
export const jsonColumn = ({ name, type, length, precision, scale, enum: values, nullable, unique, primary, generated, rowsValue }) => {
  const constraints = {
    ...(primary ? { primaryKey: true } : {}),
    ...(!primary && !nullable ? { nullable: false } : {}),
    ...(unique ? { unique: true } : {}),
  };
  return {
    name,
    type,
    ...(length === undefined ? {} : { length }),
    ...(precision === undefined ? {} : { precision }),
    ...(scale === undefined ? {} : { scale }),
    ...(values === undefined ? {} : { enum: values }),
    ...(generated === 'increment' ? { autoIncrement: true } : generated ? { generated } : {}),
    ...rowsValue,
    ...(Object.keys(constraints).length > 0 ? { constraints } : {}),
  };
};

/**
 * The changes of a JSON migration, named like the changes of a Liquibase changelog, but the join table of a many-to-many
 * relationship (createJoinTable), which TypeORM creates with its indices and its foreign keys. The tables, the columns and
 * the foreign keys are the ones TypeORM maps the entities to: a foreign key is known by its column, like TypeORM names it.
 */
const changes = {
  /** The table of an entity, with the unique constraints of the join columns of its one-to-one relationships (relationUniques). */
  createTable: (tableName, columns, relationUniques = []) => ({
    createTable: { tableName, columns: columns.map(jsonColumn), ...(relationUniques.length > 0 ? { relationUniques } : {}) },
  }),
  addColumn: (tableName, columns, relationUniques = []) => ({
    addColumn: { tableName, columns: columns.map(jsonColumn), ...(relationUniques.length > 0 ? { relationUniques } : {}) },
  }),
  /** The columns without null, refused while a row has none: the rows of the table are filled before. */
  addNotNullConstraint: (tableName, columnNames) => ({ addNotNullConstraint: { tableName, columns: columnNames.map(name => ({ name })) } }),
  dropColumn: (tableName, columnNames) => ({ dropColumn: { tableName, columns: columnNames.map(name => ({ name })) } }),
  addForeignKeyConstraint: (baseTableName, { columnName, referencedTableName, referencedColumnName, onDelete, onUpdate }) => ({
    addForeignKeyConstraint: {
      baseTableName,
      baseColumnNames: columnName,
      referencedTableName,
      referencedColumnNames: referencedColumnName,
      ...(onDelete ? { onDelete } : {}),
      ...(onUpdate ? { onUpdate } : {}),
    },
  }),
  /** The foreign key of a column, known by the column: its name is the one TypeORM gives it. */
  dropForeignKeyConstraint: (baseTableName, columnName) => ({ dropForeignKeyConstraint: { baseTableName, baseColumnNames: columnName } }),
  createJoinTable: ({ name, joinColumn, inverseJoinColumn }) => ({
    createJoinTable: { tableName: name, joinColumn: jsonJoinColumn(joinColumn), inverseJoinColumn: jsonJoinColumn(inverseJoinColumn) },
  }),
  dropTable: tableName => ({ dropTable: { tableName } }),
};

/** A column of a join table of a JSON migration, with its foreign key, named like the ones of addForeignKeyConstraint. */
const jsonJoinColumn = ({ name, type, referencedTableName, referencedColumnName, onDelete, onUpdate }) => ({
  name,
  type,
  referencedTableName,
  referencedColumnNames: referencedColumnName,
  ...(onDelete ? { onDelete } : {}),
  ...(onUpdate ? { onUpdate } : {}),
});

/**
 * The migration adding the table of an entity, at the date of its creation: its name, its class, and its operations, the
 * table with the primary key, the fields and the join columns, dropped on the down.
 */
export const entityMigration = (entity, changelogDate = entity.changelogDate, recreations = new Map()) => {
  const relationships = joinColumnRelationships(entity);
  const tableName = entity.entityTableName;
  const relationUniques = relationships
    .filter(relationship => relationship.relationshipOneToOne)
    .map(relationship => joinColumnName(relationship));
  return {
    // Created again after its removal: after the migration dropping it.
    ...migrationName(
      'AddedEntity',
      entity.entityClass,
      changelogDate,
      recreations.has(entity.name) ? { offset: MIGRATION_TIMESTAMP_OFFSET } : {},
    ),
    comment: `Added the entity ${entity.entityClass}.`,
    changes: [
      changes.createTable(
        tableName,
        [
          primaryKeyColumn(entity),
          ...entity.fields.filter(field => !field.id).map(fieldColumn),
          ...relationships.map(relationship => ({
            ...referenceColumn(joinColumnName(relationship), relationship.otherEntity),
            // Like the join column of a required relationship of JHipster Spring Boot, not null.
            nullable: !relationship.columnRequired,
          })),
        ],
        relationUniques,
      ),
    ],
    rollback: [changes.dropTable(tableName)],
  };
};

/**
 * The migration adding the constraints of an entity, its foreign keys and its join tables, when it has some: run after the
 * migrations of every table, like the constraints changelogs of JHipster run after every table.
 */
export const constraintsMigration = (entity, changelogDate = entity.changelogDate, recreations = new Map()) => {
  const joinColumns = joinColumnRelationships(entity);
  const joinTables = joinTableRelationships(entity).map(relationship => joinTable(entity, relationship));
  if (joinColumns.length === 0 && joinTables.length === 0) return undefined;
  const tableName = entity.entityTableName;
  return {
    ...migrationName(
      'AddedEntityConstraints',
      entity.entityClass,
      changelogDate,
      afterRecreations(changelogDate, [entity.name, ...referencedEntityNames(entity.relationships)], recreations),
    ),
    comment: `Added the constraints of the entity ${entity.entityClass}: its foreign keys and its join tables, after the tables they reference.`,
    changes: [
      ...joinColumns.map(relationship => changes.addForeignKeyConstraint(tableName, foreignKey(relationship))),
      ...joinTables.map(changes.createJoinTable),
    ],
    rollback: [
      ...joinTables.map(({ name }) => changes.dropTable(name)),
      ...joinColumns.map(relationship => changes.dropForeignKeyConstraint(tableName, joinColumnName(relationship))),
    ],
  };
};

/** The relationships of an entity whose join column a row must fill: the required ones. */
const requiredJoinColumnRelationships = entity => joinColumnRelationships(entity).filter(relationship => relationship.columnRequired);

/** Whether an entity gets no fake data: skipFakeData, of the application or of the entity, or an entity without table here. */
const skipsFakeData = (entity, application) =>
  Boolean(application.skipFakeData || entity.skipFakeData || entity.skipServer || entity.primaryKey?.derived);

/**
 * The number of rows the fake data of an entity can give to the rows referencing it: the users and the authorities the
 * application seeds, 2 of each, the rows of the fake data of an entity of the application, none for an entity without fake
 * data. An entity in a cycle of required relationships has none: no row of it can be stored first.
 */
const fakeDataCount = (entity, application, visiting = new Set()) => {
  if (entity.builtInUser || entity.builtInAuthority) {
    return application.generateBuiltInUserEntity && application.generateBuiltInAuthorityEntity ? 2 : 0;
  }
  if (entity.builtIn || skipsFakeData(entity, application) || visiting.has(entity)) return 0;
  const counts = requiredJoinColumnRelationships(entity).map(relationship => {
    const count = fakeDataCount(relationship.otherEntity, application, new Set([...visiting, entity]));
    // Each row of a one-to-one relationship references a row of its own; the ones of a many-to-one share them.
    return relationship.relationshipOneToOne || count === 0 ? count : FAKE_DATA_ROWS;
  });
  return Math.min(FAKE_DATA_ROWS, ...counts);
};

/**
 * When the fake data of an entity is loaded: after the fake data of the entities its rows reference, at the latest of
 * their dates (runDate), one millisecond later for each level of reference (depth); and the timestamp of its migration, after
 * the fake data of an entity it references created again after its removal, which is loaded after the table created again.
 * @param {any} entity the entity
 * @param {string} changelogDate the date of its creation
 * @param {Map<string, string>} recreations the entities created again (entityRecreations)
 * @param {Set<any>} [visiting] the entities whose rows reference this one, a cycle left out
 * @returns {{ runDate: string, depth: number, timestamp: number }}
 */
const fakeDataTiming = (entity, changelogDate, recreations, visiting = new Set()) => {
  const references = requiredJoinColumnRelationships(entity)
    .map(relationship => relationship.otherEntity)
    .filter(other => !other.builtIn && other !== entity && !visiting.has(other) && other.changelogDate)
    .map(other => fakeDataTiming(other, other.changelogDate, recreations, new Set([...visiting, entity])));
  const runDate = [changelogDate, ...references.map(reference => reference.runDate)].sort().at(-1);
  const depth = references.length > 0 ? Math.max(...references.map(reference => reference.depth)) + 1 : 0;
  // Created again after its removal: after the migration creating its table again.
  const offset = recreations.has(entity.name) ? MIGRATION_TIMESTAMP_OFFSET + 2 : FAKE_DATA_TIMESTAMP_OFFSET;
  const timestamp = Math.max(changelogDateToTimestamp(runDate) + offset + depth, ...references.map(reference => reference.timestamp + 1));
  return { runDate, depth, timestamp };
};

/** A PNG image of one transparent pixel, base64: the fake value of a binary blob. */
const FAKE_IMAGE = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=';

/**
 * A fake value of a field of a row, as the API exchanges it: the one of JHipster, but the blobs, whose fake value is the
 * path of a file of the fake data of Liquibase: a text of its own for a text blob, an image for a binary one.
 */
const fakeDataValue = (entity, field) => {
  if (field.fieldTypeBlobContent === 'text') return entity.faker.lorem.paragraph();
  if (field.fieldTypeBinary) return apiValue(field, FAKE_IMAGE);
  return apiFakeValue(field);
};

/**
 * The column of the rows of fake data of a field: its name, its type, and the type of its values when the database stores
 * another.
 * @param {any} field the field
 * @param {{ name: string, type: any }} [column] its column, the one of the field unless given
 */
const fakeDataColumn = (field, column = fieldColumn(field)) => ({
  name: column.name,
  type: column.type,
  ...(field.nodejsColumnTransformer === 'duration' ? { valueType: 'duration' } : {}),
});

/**
 * The number of the row of the other entity a row of fake data references by a relationship: the one of the same number,
 * else, the other entity having fewer rows, any of them, but none for a one-to-one relationship, each row having its own.
 */
const fakeReference = (entity, relationship, index, application) => {
  const others = fakeDataCount(relationship.otherEntity, application);
  if (index < others) return index + 1;
  return relationship.relationshipOneToOne || others === 0 ? undefined : entity.faker.number.int({ min: 1, max: others });
};

/** The column of the rows of fake data of the join column of a relationship, its values the numbers of fakeReference. */
const fakeReferenceColumn = relationship => ({
  ...referenceColumn(joinColumnName(relationship), relationship.otherEntity),
  referencedTableName: relationship.otherEntity.entityTableName,
  referencedColumnNames: relationship.otherEntity.primaryKey.name,
});

/**
 * The migration loading the fake data of an entity, based on the fake data of the JHipster reference application: run by the
 * application with the faker context only (the dev profile), after the table of the entity and the fake data its rows
 * reference. Its rows are a JSON file of its own, src/migrations/fake-data/<changelogDate>-<table>.json, which the
 * checksum of the migration does not cover, so they can be edited: each row gives the values of its columns as the API
 * exchanges them, a generated number id left to the database, and the join column of a required relationship the number of
 * the row of the other table it references, in the order of its primary key (the id that table gives its rows is not
 * known). None for an entity without fake data, or without a row its required relationships can reference.
 * @param {any} entity the entity, prepared
 * @param {any} application the application
 */
export const fakeDataMigration = (entity, application, changelogDate = entity.changelogDate, recreations = new Map()) => {
  const count = fakeDataCount(entity, application);
  if (count === 0) return undefined;
  const tableName = entity.entityTableName;
  const idColumn = primaryKeyColumn(entity);
  // The fields of the table, the id first: a number the database generates is not given.
  const fields = [
    ...entity.fields.filter(field => field.id && idColumn.generated !== 'increment'),
    ...entity.fields.filter(field => !field.id),
  ];
  const relationships = requiredJoinColumnRelationships(entity);
  const columnOf = field => (field.id ? idColumn : fieldColumn(field));
  entity.resetFakerSeed('nodejs-fake-data');
  const rows = [];
  for (let index = 0; index < count; index++) {
    const row = {};
    let complete = true;
    for (const field of fields) {
      const value = fakeDataValue(entity, field);
      if (value === undefined || value === null) {
        complete &&= !(field.id || field.fieldValidationRequired);
      } else {
        row[columnOf(field).name] = value;
      }
    }
    for (const relationship of relationships) {
      row[joinColumnName(relationship)] = fakeReference(entity, relationship, index, application);
    }
    if (complete) rows.push(row);
  }
  if (rows.length === 0) return undefined;
  const { timestamp } = fakeDataTiming(entity, changelogDate, recreations);
  const name = migrationName('FakeData', entity.entityClass, changelogDate, {
    offset: timestamp - changelogDateToTimestamp(changelogDate),
  });
  const file = `fake-data/${changelogDate}-${tableName}.json`;
  return {
    ...name,
    comment: `Loads the fake data of the entity ${entity.entityClass} into its empty table, with the ${FAKE_DATA_CONTEXT} context only: the rows of ${file}, which can be edited. Not removed on the rollback.`,
    context: FAKE_DATA_CONTEXT,
    changes: [
      {
        loadData: {
          tableName,
          file,
          columns: [...fields.map(field => fakeDataColumn(field, columnOf(field))), ...relationships.map(fakeReferenceColumn)],
        },
      },
    ],
    rollback: [],
    fakeData: { file, rows },
  };
};

/**
 * The migration loading the fake data of the fields an update changelog adds to an entity, and of the join columns it makes
 * required, based on the fake data of the
 * JHipster reference application: run with the faker context only, after the migrations of the update, the columns added. Its rows,
 * src/migrations/fake-data/<changelogDate>-<table>.json, give the values of the added columns to the rows of the table in
 * the order of its primary key, the ones the fake data of its creation loaded in a new database: a value a row already has
 * is kept. None for an entity without fake data, or without a column to give a value to: a field with a
 * default value gives it to the rows.
 * @param {{ entity: any, changelogDate: string, addedFields: any[], addedRelationships?: any[], requiredRelationships?: any[], recreations?: Map<string, string> }} changes the changes of the changelog (changelogChanges), and the entities created again (entityRecreations)
 * @param {any} application the application
 */
export const updatedFakeDataMigration = (
  { entity, changelogDate, addedFields, addedRelationships = [], requiredRelationships = [], recreations = new Map() },
  application,
) => {
  // A field with a default value gives it to the rows.
  const fields = addedFields.filter(field => !field.id && existingRowsValue(field) === undefined);
  if (fields.length + requiredRelationships.length === 0 || fakeDataCount(entity, application) === 0) return undefined;
  const tableName = entity.entityTableName;
  entity.resetFakerSeed(`nodejs-fake-data-${changelogDate}`);
  const rows = Array.from({ length: FAKE_DATA_ROWS }, (_, index) =>
    Object.fromEntries(
      [
        ...fields.map(field => [fieldColumn(field).name, fakeDataValue(entity, field)]),
        ...requiredRelationships.map(relationship => [
          joinColumnName(relationship),
          fakeReference(entity, relationship, index, application),
        ]),
      ].filter(([, value]) => value !== undefined && value !== null),
    ),
  );
  if (rows.every(row => Object.keys(row).length === 0)) return undefined;
  const file = `fake-data/${changelogDate}-${tableName}.json`;
  const { runDate } = afterRecreations(changelogDate, referencedEntityNames(addedRelationships), recreations);
  return {
    // After the fields and the relationships of the update, and the fake data of the entities created again they reference.
    ...migrationName('FakeData', entity.entityClass, changelogDate, {
      runDate,
      offset: MIGRATION_TIMESTAMP_OFFSET + (runDate ? 300 : 2),
    }),
    comment: `Loads the fake data of the columns the update of the entity ${entity.entityClass} adds or makes required into its rows, in the order of its primary key, with the ${FAKE_DATA_CONTEXT} context only: the rows of ${file}, which can be edited. Not removed on the rollback.`,
    context: FAKE_DATA_CONTEXT,
    changes: [
      {
        loadUpdateData: {
          tableName,
          file,
          primaryKey: primaryKeyColumn(entity).name,
          columns: [...fields.map(field => fakeDataColumn(field)), ...requiredRelationships.map(fakeReferenceColumn)],
        },
      },
    ],
    rollback: [],
    fakeData: { file, rows },
  };
};

const FOREIGN_KEY_ACTIONS = new Set(['NO ACTION', 'RESTRICT', 'CASCADE', 'SET NULL', 'SET DEFAULT']);

/**
 * The onDelete and the onUpdate of a relationship, the ones of a foreign key: in its options, or declared by itself like a
 * changelog records them. Like JHipster, any other value is left out.
 */
export const foreignKeyActions = relationship =>
  Object.fromEntries(
    ['onDelete', 'onUpdate']
      .map(action => [action, relationship[action] ?? relationship.options?.[action]])
      .filter(([, value]) => FOREIGN_KEY_ACTIONS.has(value)),
  );

/** The name of the action of a foreign key in the options of a TypeORM relationship. */
const typeormAction = action => (action === 'SET DEFAULT' ? 'DEFAULT' : action);

/** The mutations of a relationship: the options of its @ManyToOne or its @OneToOne, with the ones of its foreign key. */
export const mutateRelationOptions = {
  __override__: false,
  nodejsRelationOptions: relationship => {
    const { onDelete, onUpdate } = foreignKeyActions(relationship);
    const options = [
      relationship.columnRequired && 'nullable: false',
      onDelete && `onDelete: '${typeormAction(onDelete)}'`,
      onUpdate && `onUpdate: '${typeormAction(onUpdate)}'`,
    ].filter(Boolean);
    return options.length > 0 ? `, { ${options.join(', ')} }` : '';
  },
};

/** The foreign key of the join column of a relationship, with its onDelete and onUpdate like the changelog of Liquibase. */
const foreignKey = relationship => ({
  columnName: joinColumnName(relationship),
  referencedTableName: relationship.otherEntity.entityTableName,
  referencedColumnName: relationship.otherEntity.primaryKey.name,
  ...foreignKeyActions(relationship),
});

/**
 * The migrations of a changelog of an entity, of this generation: for its creation the table of the entity at its date
 * (nodejsMigration), then its constraints (nodejsConstraintsMigration); for an update its fields (nodejsUpdatedMigration),
 * then its relationships (nodejsUpdatedConstraintsMigration), after the constraints of every entity, then the fake data
 * of its added fields (nodejsUpdatedFakeDataMigration) and their not null constraints
 * (nodejsUpdatedRequiredFieldsMigration); for its removal its
 * join tables and its table (nodejsRemovedMigration), after the updates of the entities whose relationships referenced it.
 * @param {any} changelog the changelog
 * @param {any} entity the entity, prepared: none for a removal
 * @param {any[]} entities the entities of the application, prepared
 * @param {Map<string, string>} [recreations] the entities created again after their removal (entityRecreations)
 * @param {any} [application] the application: without it, no fake data
 */
export const changelogMigrations = (changelog, entity, entities, recreations = new Map(), application = { skipFakeData: true }) => {
  const { changelogDate } = changelog;
  if (changelog.operation === 'create') {
    return {
      nodejsMigration: entityMigration(entity, changelogDate, recreations),
      nodejsFakeDataMigration: fakeDataMigration(entity, application, changelogDate, recreations),
      nodejsConstraintsMigration: constraintsMigration(entity, changelogDate, recreations),
    };
  }
  if (changelog.operation === 'update') {
    const changes = { entity, changelogDate, recreations, ...changelogChanges(changelog, entity, entities) };
    return {
      nodejsUpdatedMigration: updatedEntityMigration(changes),
      // The relationships after the fields, whose join columns may reference them.
      nodejsUpdatedConstraintsMigration: updatedConstraintsMigration(changes),
      nodejsUpdatedFakeDataMigration: updatedFakeDataMigration(changes, application),
      // The rows filled, the ones of the fake data by it.
      nodejsUpdatedRequiredFieldsMigration: updatedRequiredFieldsMigration(changes),
    };
  }
  return { nodejsRemovedMigration: removedEntityMigration(changelog) };
};

/**
 * The migration of the removal of an entity, like the dropTable of Liquibase: the join tables it owned, then its table, from
 * the entity before the changelog (its previousEntity). The relationships of the other entities referencing it are removed
 * with it, their join columns and their join tables dropped by their update migrations, dated before.
 * @param {any} changelog the removal changelog of this generation
 */
export const removedEntityMigration = ({ entityName, changelogDate, previousEntity }) => {
  const tableName = previousEntity.entityTableName;
  const joinTables = previousEntity.relationships.filter(hasJoinTable).map(relationship => relationship.joinTable.name);
  return {
    ...migrationName('RemovedEntity', `${entityName.charAt(0).toUpperCase()}${entityName.slice(1)}`, changelogDate),
    comment: `Removed the entity ${entityName}: its join tables and its table dropped, not restored on the rollback, nor their values.`,
    entityName,
    tableName,
    joinTables,
    changes: [...joinTables.map(changes.dropTable), changes.dropTable(tableName)],
    rollback: [],
  };
};

/**
 * The class of a migration a former version of the blueprint wrote as TypeScript, by the name of its file:
 * `<changelogDate>-<kind><Entity>`, its class `<kind><Entity><timestamp>`, or a file named up to 0.0.2 of the blueprint,
 * `<timestamp>-<kind><Entity>`, which a changelog of an update recorded then keeps.
 */
export const migrationOfFile = fileName => {
  const [, changelogDate, kind, entityClass] =
    new RegExp(`^(\\d{14})-(${Object.keys(migrationTimestampOffsets).join('|')})(\\w+)$`).exec(fileName) ?? [];
  if (changelogDate) {
    return { fileName, className: migrationName(kind, entityClass, changelogDate).className };
  }
  return { fileName, className: fileName.replace(/^(\d{13})-(\w+)$/, '$2$1') };
};

/**
 * The fields and the relationships an update changelog of an entity adds and removes: the added ones the entity has,
 * prepared; the removed ones the entity before the changelog has (its previousEntity, of this generation only), by the
 * names of their columns. A relationship changed in its type, its other entity, its side or its join column
 * (recreatedRelationships) is removed and added again; the foreign key of one changed in its onDelete or its onUpdate only
 * (optionsChangedRelationships, with the actions it had) is replaced, like the Liquibase changelog of JHipster Spring Boot. The join columns to make required are the ones of the
 * required relationships added and of the ones that were not required (requiredRelationships). A field changed (its type, its
 * validations) and a relationship no longer required (optionalRelationships) are not migrated.
 * @param {any} changelog the update changelog of this generation
 * @param {any} entity the entity, prepared
 * @param {any[]} entities the entities of the application, prepared
 */
export const changelogChanges = (changelog, entity, entities) => {
  const { previousEntity, recreatedRelationships } = changelog;
  const named = (items, names, key) => items.filter(item => names.includes(item[key]));
  const addedRelationships = named(entity.relationships, [...changelog.addedRelationships, ...recreatedRelationships], 'relationshipName');
  const previousRelationship = ({ relationshipName }) =>
    previousEntity.relationships.find(relationship => relationship.relationshipName === relationshipName);
  // The relationships changed in their options, the ones of their foreign key or whether they are required.
  const changedRelationships = named(entity.relationships, changelog.optionsChangedRelationships ?? [], 'relationshipName').filter(
    hasJoinColumn,
  );
  const isRequired = relationship => Boolean(relationship.columnRequired);
  return {
    addedFields: named(entity.fields, changelog.addedFields, 'fieldName'),
    removedFields: named(previousEntity.fields, changelog.removedFields, 'fieldName'),
    addedRelationships,
    requiredRelationships: [
      ...addedRelationships.filter(hasJoinColumn),
      ...changedRelationships.filter(relationship => !isRequired(previousRelationship(relationship))),
    ].filter(isRequired),
    optionalRelationships: changedRelationships.filter(
      relationship => !isRequired(relationship) && isRequired(previousRelationship(relationship)),
    ),
    removedRelationships: named(
      previousEntity.relationships,
      [...changelog.removedRelationships, ...recreatedRelationships],
      'relationshipName',
    ).map(relationship => removedRelationship(relationship, entities)),
    changedActionsRelationships: changedRelationships
      .map(relationship => ({ relationship, previousActions: foreignKeyActions(previousRelationship(relationship)) }))
      .filter(({ relationship, previousActions }) => !isDeepStrictEqual(foreignKeyActions(relationship), previousActions)),
  };
};

/**
 * The names of the fields an update changelog changes in their column (their type, their validations), which is not
 * migrated: a field changed in its default value only keeps its column, the rows having theirs.
 * @param {any} changelog the update changelog of this generation
 */
export const changedColumnFields = ({ changedFields = [], entity, previousEntity }) => {
  const column = (state, fieldName) => ({
    ...state.fields.find(field => field.fieldName === fieldName),
    defaultValue: undefined,
    defaultValueComputed: undefined,
  });
  return changedFields.filter(fieldName => !isDeepStrictEqual(column(previousEntity, fieldName), column(entity, fieldName)));
};

/**
 * A relationship of the entity before a changelog, as the changelog records it (its type, its side, its other entity and its
 * join table), with the properties of a relationship the migrations name its join column by: its field, and the primary key
 * of its other entity (id when the other entity is no longer).
 */
const removedRelationship = (relationship, entities) => {
  const otherEntity = entities.find(entity => entity.name.toLowerCase() === relationship.otherEntityName.toLowerCase());
  return {
    ...relationship,
    relationshipFieldName: `${relationship.relationshipName.charAt(0).toLowerCase()}${relationship.relationshipName.slice(1)}`,
    otherEntity: otherEntity ?? { primaryKey: { name: 'id' } },
  };
};

/**
 * The value the rows of a table get for a field added to it, its default value (@DefaultValue), like the default value of the
 * added column gives it to them in a changelog of Liquibase: a value, as the API exchanges it, or an expression of the
 * database. None for a field without one.
 */
const existingRowsValue = field => {
  const { defaultValue = field.options?.defaultValue, defaultValueComputed = field.options?.defaultValueComputed } = field;
  if (defaultValueComputed !== undefined) return { valueComputed: String(defaultValueComputed) };
  if (defaultValue === undefined) return undefined;
  const value = field.fieldTypeBoolean ? String(defaultValue) === 'true' : field.fieldTypeNumeric ? Number(defaultValue) : defaultValue;
  // An ISO-8601 duration, with its sign and in any case like Duration.parse of Java, stored as its nanoseconds.
  return { value, ...(field.nodejsColumnTransformer === 'duration' && /^[-+]?P/i.test(String(value)) ? { valueType: 'duration' } : {}) };
};

/**
 * The migration of the not null constraints of the required fields and relationships an update changelog adds to an entity,
 * and of the relationships it makes required, apart from the ones adding their columns, which a table with rows would refuse: like the constraints changelog of Liquibase, it stops while a row has no
 * value. The join columns and the columns of the fields without a default value are the ones to fill before it
 * (columnsToFill). It runs after the join columns, which wait for the entities created again they reference. None without a
 * column to make required.
 * @param {{ entity: any, changelogDate: string, addedFields: any[], addedRelationships?: any[], requiredRelationships?: any[], recreations?: Map<string, string> }} changes the changes of the changelog (changelogChanges), and the entities created again (entityRecreations)
 */
export const updatedRequiredFieldsMigration = ({
  entity,
  changelogDate,
  addedFields,
  addedRelationships = [],
  requiredRelationships = [],
  recreations = new Map(),
}) => {
  const requiredFields = addedFields.filter(field => field.fieldValidationRequired);
  if (requiredFields.length + requiredRelationships.length === 0) return undefined;
  const columnNames = fields => [...fields.map(field => fieldColumn(field).name), ...requiredRelationships.map(joinColumnName)];
  const { runDate } = afterRecreations(changelogDate, referencedEntityNames(addedRelationships), recreations);
  return {
    ...migrationName('UpdatedEntityRequiredFields', entity.entityClass, changelogDate, { runDate }),
    comment: `Added the not null constraints of the required fields and relationships of the update of the entity ${entity.entityClass}, refused while a row has no value: fill the rows before it. Kept on the rollback, the ones of the migrations adding the columns dropping them.`,
    columnsToFill: columnNames(requiredFields.filter(field => existingRowsValue(field) === undefined)),
    changes: [changes.addNotNullConstraint(entity.entityTableName, columnNames(requiredFields))],
    rollback: [],
  };
};

/**
 * The migration of the fields of an entity an update changelog changes, like the updated_entity changelog of Liquibase: the
 * columns of the added fields, nullable until the rows of the table have a value (updatedRequiredFieldsMigration), with the
 * default value of the field for them, and the names of the columns of the removed fields. None without an added or a removed
 * field.
 * @param {{ entity: any, changelogDate: string, addedFields: any[], removedFields: any[] }} changes the changes of the changelog (changelogChanges)
 */
export const updatedEntityMigration = ({ entity, changelogDate, addedFields, removedFields }) => {
  if (addedFields.length === 0 && removedFields.length === 0) return undefined;
  const tableName = entity.entityTableName;
  const addedColumns = addedFields.map(field => ({ ...fieldColumn(field), nullable: true, rowsValue: existingRowsValue(field) }));
  const removedColumnNames = removedFields.map(field => field.columnName);
  return {
    ...migrationName('UpdatedEntity', entity.entityClass, changelogDate),
    comment: `Updated the fields of the entity ${entity.entityClass}: the columns of its added fields, the ones of its removed fields dropped, not restored on the rollback, nor their values.`,
    changes: [
      ...(addedColumns.length > 0 ? [changes.addColumn(tableName, addedColumns)] : []),
      ...(removedColumnNames.length > 0 ? [changes.dropColumn(tableName, removedColumnNames)] : []),
    ],
    rollback:
      addedColumns.length > 0
        ? [
            changes.dropColumn(
              tableName,
              addedColumns.map(column => column.name),
            ),
          ]
        : [],
  };
};

/** Whether a relationship has a join column: a many-to-one one, or a one-to-one one on its owner side. */
const hasJoinColumn = ({ relationshipType, ownerSide }) =>
  relationshipType === 'many-to-one' || (relationshipType === 'one-to-one' && ownerSide);

/** Whether a relationship has a join table: a many-to-many one on its owner side. */
const hasJoinTable = ({ relationshipType, ownerSide }) => relationshipType === 'many-to-many' && ownerSide;

/**
 * The migration of the relationships of an entity an update changelog changes, like the updated_entity_constraints changelog
 * of Liquibase: the join columns with their foreign keys and the join tables of the added relationships, and the ones of
 * the removed relationships dropped. None without a join column or a join table added or removed.
 * @param {{ entity: any, changelogDate: string, addedRelationships: any[], removedRelationships: any[], changedActionsRelationships?: any[], recreations?: Map<string, string> }} changes the changes of the changelog (changelogChanges), and the entities created again (entityRecreations)
 */
export const updatedConstraintsMigration = ({
  entity,
  changelogDate,
  addedRelationships,
  removedRelationships,
  changedActionsRelationships = [],
  recreations = new Map(),
}) => {
  const tableName = entity.entityTableName;
  const addedJoinColumnRelationships = addedRelationships.filter(hasJoinColumn);
  const addedJoinColumns = addedJoinColumnRelationships.map(relationship => ({
    ...referenceColumn(joinColumnName(relationship), relationship.otherEntity),
    nullable: true,
  }));
  const relationUniques = addedJoinColumnRelationships
    .filter(relationship => relationship.relationshipType === 'one-to-one')
    .map(joinColumnName);
  const addedJoinTables = addedRelationships.filter(hasJoinTable).map(relationship => joinTable(entity, relationship));
  const removedJoinColumns = removedRelationships.filter(hasJoinColumn).map(joinColumnName);
  const removedJoinTables = removedRelationships.filter(hasJoinTable).map(relationship => relationship.joinTable.name);
  // The foreign keys replaced, dropped and added again with their new actions and, on the rollback, the actions they had.
  const changedForeignKeys = changedActionsRelationships.map(({ relationship }) => foreignKey(relationship));
  const previousForeignKeys = changedActionsRelationships.map(({ relationship, previousActions }) => ({
    ...foreignKey(relationship),
    onDelete: undefined,
    onUpdate: undefined,
    ...previousActions,
  }));
  const replaceForeignKeys = foreignKeys =>
    foreignKeys.flatMap(each => [
      changes.dropForeignKeyConstraint(tableName, each.columnName),
      changes.addForeignKeyConstraint(tableName, each),
    ]);
  const up = [
    ...removedJoinTables.map(changes.dropTable),
    ...(removedJoinColumns.length > 0 ? [changes.dropColumn(tableName, removedJoinColumns)] : []),
    ...(addedJoinColumns.length > 0
      ? [
          changes.addColumn(tableName, addedJoinColumns, relationUniques),
          ...addedJoinColumnRelationships.map(relationship => changes.addForeignKeyConstraint(tableName, foreignKey(relationship))),
        ]
      : []),
    ...replaceForeignKeys(changedForeignKeys),
    ...addedJoinTables.map(changes.createJoinTable),
  ];
  if (up.length === 0) return undefined;
  return {
    ...migrationName(
      'UpdatedEntityConstraints',
      entity.entityClass,
      changelogDate,
      afterRecreations(changelogDate, referencedEntityNames(addedRelationships), recreations),
    ),
    comment: `Updated the relationships of the entity ${entity.entityClass}: the join columns, their foreign keys and the join tables of its removed relationships dropped, not restored on the rollback, nor their values, the ones of its added relationships, the foreign keys of its changed onDelete and onUpdate replaced.`,
    changes: up,
    rollback: [
      ...replaceForeignKeys(previousForeignKeys),
      ...addedJoinTables.map(({ name }) => changes.dropTable(name)),
      ...(addedJoinColumns.length > 0
        ? [
            changes.dropColumn(
              tableName,
              addedJoinColumns.map(column => column.name),
            ),
          ]
        : []),
    ],
  };
};

/** The JSON Schema of the JSON migrations, generated with the application, from the folder of the migrations. */
export const JSON_MIGRATION_SCHEMA = './support/json-migration.schema.json';

/**
 * A value with the keys of its objects sorted, at every depth: the checksum of a migration does not depend on their order,
 * which a formatter or an editor of the JSON may change.
 */
const sortedKeys = value =>
  Array.isArray(value)
    ? value.map(sortedKeys)
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map(key => [key, sortedKeys(value[key])]),
        )
      : value;

/**
 * The checksum of the content of a JSON migration, all of it but its $schema and its checksum, whatever the order of its
 * keys: the generated application refuses a migration whose content is no longer the one it was written with, like Liquibase
 * refuses a changeSet changed since it ran (src/migrations/support/json-migration.ts computes it the same way).
 * @param {Record<string, unknown>} content the content of the migration
 */
export const jsonMigrationChecksum = content =>
  `sha256:${createHash('sha256')
    .update(JSON.stringify(sortedKeys(content)))
    .digest('hex')}`;

/**
 * The JSON of a migration of a changelog, which the generated application reads: its JSON Schema, the version of its
 * format, its name, what it does (comment), the checksum of its content, its changes and the ones of its rollback.
 * A migration of a context (the fake data) has it, the application running it with that context only.
 * @param {{ className: string, comment: string, context?: string, changes: any[], rollback: any[] }} migration the migration
 */
export const jsonMigration = ({ className, comment, context, changes, rollback }) => {
  const content = { version: JSON_MIGRATION_VERSION, name: className, comment, ...(context ? { context } : {}), changes, rollback };
  const { version, name } = content;
  return {
    $schema: JSON_MIGRATION_SCHEMA,
    version,
    name,
    comment,
    ...(context ? { context } : {}),
    checksum: jsonMigrationChecksum(content),
    changes,
    rollback,
  };
};

/**
 * The join table of the authorities of the built-in users, named like TypeORM names the junction table of the @JoinTable()
 * of User.authorities: the tables and the property, its columns the tables and their primary keys.
 */
export const userAuthorityJoinTable = ({ user, authority }) => ({
  name: `${user.entityTableName}_authorities_${authority.entityTableName}`,
  joinColumn: joinColumnWithCode({
    ...referenceColumn(typeormCamelCase(`${user.entityTableName}_${user.primaryKey.name}`), user),
    referencedTableName: user.entityTableName,
    referencedColumnName: user.primaryKey.name,
  }),
  inverseJoinColumn: joinColumnWithCode({
    name: typeormCamelCase(`${authority.entityTableName}_name`),
    type: 'String',
    referencedTableName: authority.entityTableName,
    referencedColumnName: 'name',
  }),
});
