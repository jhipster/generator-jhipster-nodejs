import { describe, expect, it } from 'expect-node';

import { samplesPerRecord, uniqueSamples } from './test-samples.js';

/** A field of a prepared entity, giving the values in turn and undefined after them. */
const fakeField = (field, values) => {
  const left = [...values];
  return { propertyName: field.fieldName, generateFakeData: () => left.shift(), ...field };
};
const samples = (fields, count) =>
  uniqueSamples(
    { fields, resetFakerSeed: () => undefined },
    Object.fromEntries(fields.map(({ fieldName }) => [fieldName, 'sampled'])),
    count,
  );

describe('uniqueSamples', () => {
  it('should give each sample the id the client gives and the unique fields', () => {
    const fields = [
      fakeField({ fieldName: 'slug', id: true }, ['a', 'b']),
      fakeField({ fieldName: 'rank', fieldValidateRules: ['unique'], unique: true }, [1, 2]),
      fakeField({ fieldName: 'name' }, ['x', 'y']),
    ];
    expect(samples(fields, 2)).toEqual([
      { slug: 'a', rank: 1 },
      { slug: 'b', rank: 2 },
    ]);
  });

  it('should give the values as the API exchanges them', () => {
    const fields = [
      fakeField({ fieldName: 'since', fieldValidateRules: ['unique'], unique: true }, [new Date('2026-01-02T03:04:05.678Z')]),
    ];
    expect(samples(fields, 1)).toEqual([{ since: '2026-01-02T03:04:05.000Z' }]);
  });

  it('should clear a unique field without a value left', () => {
    const fields = [
      fakeField({ fieldName: 'slug', id: true }, ['a', 'b']),
      fakeField({ fieldName: 'level', fieldValidateRules: ['unique'], unique: true }, [1]),
    ];
    expect(samples(fields, 2)).toEqual([
      { slug: 'a', level: 1 },
      { slug: 'b', level: null },
    ]);
  });

  it('should have nothing for an entity without such fields', () => {
    expect(samples([fakeField({ fieldName: 'name' }, ['x'])], 1)).toBeUndefined();
  });

  it('should not go through the entities requiring one without such fields', () => {
    const entity = {
      fields: [fakeField({ fieldName: 'name' }, ['x'])],
      get otherRelationships() {
        throw new Error('The relationships were read');
      },
    };
    expect(uniqueSamples(entity, { name: 'sampled' })).toBeUndefined();
  });

  it('should leave out a field the values of the sample do not have', () => {
    const fields = [fakeField({ fieldName: 'slug', id: true }, ['a'])];
    expect(uniqueSamples({ fields, resetFakerSeed: () => undefined }, {}, 1)).toBeUndefined();
  });
});

describe('samplesPerRecord', () => {
  /** An entity required by relationships of the owners given, prepared like JHipster does. */
  const requiredBy = (owners, relationship = {}) => {
    const entity = { entityRestLayer: true, relationships: [], otherRelationships: [] };
    for (const nodejsOwnerEntity of owners) {
      const required = {
        relationshipOneToOne: true,
        relationshipRequired: true,
        relationshipValidateRules: ['required'],
        persistableRelationship: true,
        otherEntity: entity,
        nodejsOwnerEntity,
        ...relationship,
      };
      nodejsOwnerEntity.relationships.push(required);
      entity.otherRelationships.push(required);
    }
    return entity;
  };

  it('should count the required one-to-one relationships of a record, the ones of its samples too', () => {
    const shop = requiredBy([]);
    const address = requiredBy([shop, shop]);
    expect(samplesPerRecord(shop)).toBe(1);
    expect(samplesPerRecord(address)).toBe(2);
    expect(samplesPerRecord(requiredBy([address, shop]))).toBe(3);
  });

  it('should not add the relationships of different entities, nor count the ones sharing a sample', () => {
    expect(samplesPerRecord(requiredBy([requiredBy([]), requiredBy([])]))).toBe(1);
    const shop = requiredBy([]);
    expect(samplesPerRecord(requiredBy([shop, shop], { relationshipOneToOne: false }))).toBe(1);
  });
});
