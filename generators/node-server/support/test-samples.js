// @ts-check
import { generateEntitySamples, isRequiredRelationship } from 'generator-jhipster/generators/base-application/support';

import { apiFakeEntity, apiFakeValue, apiValue } from './api-fake-data.js';

/**
 * The samples of an entity with values no two records share: a spec stores one for each of its tests through a required
 * one-to-one relationship, at most sixteen of them, and one more for each other required relationship to the same entity.
 */
const UNIQUE_SAMPLES = 60;

/**
 * The test samples of the entities (e2e/samples), like the test samples of the Angular client of JHipster: a sample of a
 * new record and the references of its required relationships to the stored samples of the other entities, like the
 * createEntity of the resource tests of JHipster Spring Boot. The mutations of the relationships (relationshipDefaults)
 * and of the entities (entityDefaults) the templates render.
 */

/** Whether a relationship is a required one the entity stores, its join column not null. */
const isStoredRequired = relationship => Boolean(isRequiredRelationship(relationship) && relationship.persistableRelationship);

/**
 * Whether a chain of required relationships the entities store comes back to an entity of the chain, like the
 * hasCyclicRequiredRelationship of JHipster but by the stored sides only: a required side the entity does not store (the
 * inverse side of a many-to-many) is ignored in a body, and needs no record.
 */
const hasCyclicStoredRequired = (entity, path = new Set()) => {
  if (path.has(entity)) return true;
  path.add(entity);
  const cyclic = (entity.relationships ?? []).some(
    relationship => isStoredRequired(relationship) && hasCyclicStoredRequired(relationship.otherEntity, path),
  );
  path.delete(entity);
  return cyclic;
};

/**
 * Whether the samples store a record for a required relationship: of another entity of the application or the built-in
 * User, the related entities of a cycle of required relationships left out like the createEntity of JHipster Spring Boot.
 */
const isSampleRelationship = relationship =>
  isStoredRequired(relationship) &&
  !hasCyclicStoredRequired(relationship.otherEntity) &&
  (relationship.otherEntity.builtInUser || relationship.otherEntity.entityRestLayer);

/**
 * The values no two records of the sample share, the id the client gives and the unique fields, for each new record. A
 * unique field without a value left is null, which records can share.
 */
export const uniqueSamples = (entity, values, count = UNIQUE_SAMPLES) => {
  const fields = entity.fields.filter(field => field.fieldName in values && (field.id || field.fieldValidateRules?.includes('unique')));
  if (fields.length === 0) return undefined;
  const [samples] = generateEntitySamples(entity, {
    seed: 'nodejs-unique-samples',
    batches: [{ fields, count }],
  });
  return samples.map(sample =>
    Object.fromEntries(fields.map(field => [field.fieldName, apiValue(field, sample[field.fieldName]) ?? null])),
  );
};

/** The mutations of a relationship. */
export const mutateRequiredReference = {
  __override__: false,
  // The reference the mocked controller tests send for a required relationship the entity stores, an id of the type of
  // the other entity: the service is a mock, any id of that type.
  nodejsMockReference: relationship => {
    if (!isStoredRequired(relationship)) return undefined;
    const { otherEntity, collection, relationshipName } = relationship;
    const idField = otherEntity.primaryKey.fields[0];
    otherEntity.resetFakerSeed(`nodejs-e2e-mock-${relationshipName}`);
    const reference = `{ ${idField.fieldName}: ${idField.generateFakeData('ts')} }`;
    return collection ? `[${reference}]` : reference;
  },
};

/**
 * The mutations of an entity, once the entities, their fields and their relationships are prepared.
 * @param {{ databaseTypeSql?: boolean }} application
 */
export const mutateTestSamples = ({ databaseTypeSql }) => ({
  __override__: false,
  // The TypeScript storing a record of the entity in the end-to-end tests, and removing the one of an id: by its REST API,
  // or in the database for a read-only entity, whose REST API does not write (e2e/read-only-records.ts).
  nodejsTestRecord: ({ readOnly, persistClass, entityApiUrl, primaryKey }) => {
    const api = `/api/${entityApiUrl}`;
    // The id in the path of a request: a text id the client gives can have a character the path reserves, like ?.
    const pathId = id => (primaryKey.typeString && !primaryKey.autoGenerate ? `encodeURIComponent(${id})` : id);
    return {
      pathId,
      store: values =>
        readOnly
          ? `storeReadOnly(app, ${persistClass}, '${api}', ${values})`
          : `request(app.getHttpServer()).post('${api}').send(${values}).expect(201)`,
      remove: id =>
        readOnly
          ? `removeReadOnly(app, ${persistClass}, { ${primaryKey.name}: ${id} })`
          : `request(app.getHttpServer()).delete(\`${api}/\${${pathId(id)}}\`).expect(204)`,
    };
  },
  // The test samples of the entity: the values of a new record, the references of its required relationships (the stored
  // sample, a new one for a one-to-one relationship, whose join column is unique, a new user for the built-in User), and
  // the samples of the other entities they import.
  nodejsTestSample: entity => {
    entity.resetFakerSeed('nodejs-test-samples');
    const relationships = entity.relationships.filter(isSampleRelationship);
    const { values } = apiFakeEntity(entity);
    return {
      values: JSON.stringify(values),
      uniqueSamples: JSON.stringify(uniqueSamples(entity, values)),
      references: relationships.map(({ propertyName, collection, relationshipOneToOne, otherEntity }) => {
        const id = otherEntity.primaryKey.name;
        const record = otherEntity.builtInUser
          ? 'storeUser(app)'
          : `${otherEntity.entityInstance}Samples.${relationshipOneToOne ? 'storeSample' : 'storedSample'}(app)`;
        const reference = `{ ${id}: (await ${record}).${id} }`;
        return { propertyName, reference: collection ? `[${reference}]` : reference };
      }),
      otherEntities: [...new Set(relationships.map(({ otherEntity }) => otherEntity).filter(otherEntity => !otherEntity.builtInUser))],
      user: relationships.some(({ otherEntity }) => otherEntity.builtInUser),
    };
  },
  // The fake data of the mocked end-to-end tests, reproducible (the faker of the entity is seeded): distinct ids of the type
  // of the primary key, as TypeScript literals, a value for each field as the API exchanges it, an id the pipe of the path
  // rejects (neither a number nor a UUID), the user a partial update sets as the last modifier, and the valid values of the
  // validated fields, for the global ValidationPipe, and a value under the min of a field.
  nodejsMockE2e: entity => {
    if (!entity.entityRestLayer) return undefined;
    const { faker, fields, primaryKey } = entity;
    const definedValues = (items, name) =>
      items.map(field => [field[name], apiFakeValue(field)]).filter(([, value]) => value !== undefined && value !== null);
    entity.resetFakerSeed('nodejs-e2e-mock');
    const [idField] = primaryKey.fields;
    const [entityId, unknownId, anotherId] = [
      idField.generateFakeData('ts'),
      idField.generateFakeData('ts'),
      idField.generateFakeData('ts'),
    ];
    const fakeFields = definedValues(
      fields.filter(field => !field.id && !field.transient && !field.collection),
      'propertyName',
    );
    const invalidId = faker.lorem.word({ length: { min: 5, max: 10 } });
    const patcher = faker.internet.username();
    entity.resetFakerSeed('nodejs-e2e');
    // The fields a request gives: one read only in the REST API is left out of its body, its value never validated.
    const validatedFields = fields.filter(
      field => !field.id && field.fieldValidate && field.fieldType !== 'byte[]' && !field.restAccessReadOnly,
    );
    // A number under the min of a field, and the code of its field error: the @DecimalMin of a decimal, like Bean Validation.
    const minField = validatedFields.find(field => field.fieldTypeNumeric && field.fieldValidationMin);
    const belowMin = minField && {
      fieldName: minField.fieldName,
      value: Number(minField.fieldValidateRulesMin) - 1,
      code: minField.fieldTypeFloat || minField.fieldTypeDouble || minField.fieldTypeBigDecimal ? 'DecimalMin' : 'Min',
    };
    return {
      entityId,
      unknownId,
      anotherId,
      fakeFields,
      invalidId,
      patcher,
      validatedFields,
      belowMin,
      validValues: Object.fromEntries(definedValues(validatedFields, 'fieldName')),
    };
  },
  // The id of a stored record in the tests of the service of the entity, as a TypeScript literal: on MongoDB the one of a
  // document, which the service looks for only.
  nodejsStoredId: entity => {
    entity.resetFakerSeed('nodejs-stored-id');
    return databaseTypeSql ? entity.primaryKey.fields[0].generateFakeData('ts') : `'${entity.faker.database.mongodbObjectId()}'`;
  },
  // The values of a creation and of an update of the database end-to-end tests, as the API exchanges them.
  nodejsDatabaseE2e: entity => {
    if (!entity.entityRestLayer) return undefined;
    entity.resetFakerSeed('nodejs-database-e2e');
    return { created: apiFakeEntity(entity), updated: apiFakeEntity(entity) };
  },
  // The samples the database end-to-end tests read the required references from: the entity, the related records of its
  // relationship tests (on a SQL database) and the owners of its mappedBy one-to-one relationships.
  nodejsRequiredSamples: entity => {
    const related = entity.relationships.filter(
      relationship =>
        relationship.relationshipOneToOne ||
        (databaseTypeSql && (relationship.persistableRelationship || relationship.otherRelationship?.propertyName)),
    );
    // Once each, by the name: the other entity of a relationship of the entity to itself is not the object the mutation gets.
    const sampleEntities = [entity, ...related.map(({ otherEntity }) => otherEntity)].filter(
      (sampleEntity, index, all) =>
        all.findIndex(other => other.name === sampleEntity.name) === index &&
        sampleEntity.entityRestLayer &&
        sampleEntity.relationships.some(isSampleRelationship),
    );
    return {
      entities: sampleEntities.map(({ entityInstance, entityFileName }) => ({ entityInstance, entityFileName })),
      // The spread of the references into the values a test sends.
      spreads: Object.fromEntries(
        sampleEntities.map(({ entityInstance }) => [entityInstance, `, ...(await ${entityInstance}Samples.requiredReferences(app))`]),
      ),
    };
  },
});
