import { describe, expect, it } from 'expect-node';

import { entityEnums, serverEnumInfo, serverEnumValues } from './enums.js';

const enumValues = [
  { name: 'SMALL', value: 'small_size' },
  { name: 'LARGE', value: 'large_size' },
];

describe('serverEnumInfo', () => {
  it('should give each value of the enum its name, the custom values being labels of the client', () => {
    const applicationEnum = { enumName: 'Size', enumInstance: 'size', enums: ['SMALL (small_size)', 'LARGE (large_size)'], enumValues };
    expect(serverEnumInfo(applicationEnum).enumValues.map(({ name, value }) => [name, value])).toEqual([
      ['SMALL', 'SMALL'],
      ['LARGE', 'LARGE'],
    ]);
  });
});

describe('serverEnumValues', () => {
  it('should give the names of the values of the enum of a field', () => {
    expect(serverEnumValues({ enumValues })).toEqual(['SMALL', 'LARGE']);
  });
});

describe('entityEnums', () => {
  it('should give each enum of the fields of an entity once', () => {
    const size = { fieldIsEnum: true, fieldType: 'Size', enumFileName: 'size' };
    const fields = [
      { fieldType: 'String' },
      size,
      { ...size },
      { fieldIsEnum: true, fieldType: 'BookFormat', enumFileName: 'book-format' },
    ];
    expect(entityEnums({ fields })).toEqual([
      { enumName: 'Size', enumFileName: 'size' },
      { enumName: 'BookFormat', enumFileName: 'book-format' },
    ]);
  });
});
