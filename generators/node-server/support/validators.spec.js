import { describe, expect, it } from 'expect-node';

import { fieldIntegerDigits, fieldTypeValidators } from './validators.js';

describe('support - validators', () => {
  describe('fieldTypeValidators', () => {
    it('limits a BigDecimal in SQL to the 19 digits its decimal(21,2) column stores before the point', () => {
      expect(fieldTypeValidators({ fieldType: 'BigDecimal' }, { databaseTypeSql: true })).toEqual(['@IsNumber()', '@IntegerDigits(19)']);
    });

    it('does not limit the digits of a BigDecimal out of SQL', () => {
      expect(fieldTypeValidators({ fieldType: 'BigDecimal' }, { databaseTypeMongodb: true })).toEqual(['@IsNumber()']);
      expect(fieldTypeValidators({ fieldType: 'BigDecimal' })).toEqual(['@IsNumber()']);
    });

    it('does not limit the digits of another number in SQL', () => {
      expect(fieldTypeValidators({ fieldType: 'Double' }, { databaseTypeSql: true })).toEqual(['@IsNumber()']);
    });
  });

  describe('the pattern of an instant', () => {
    for (const fieldType of ['Instant', 'ZonedDateTime']) {
      const [matches, iso] = fieldTypeValidators({ fieldType });
      const pattern = new RegExp(matches.slice(matches.indexOf('/') + 1, matches.lastIndexOf('/')));

      it(`takes a ${fieldType} with its time and its offset`, () => {
        for (const value of ['2026-12-31T10:00Z', '2026-12-31T14:25:10.123456789Z', '2026-12-31T23:30:00-03:00']) {
          expect(pattern.test(value)).toBe(true);
        }
      });

      it(`refuses a ${fieldType} without its day, its time or its offset, and a day that does not exist`, () => {
        for (const value of ['2026-W10', '2026-12', '2026-12-31', '2026-12-31T10:00:00', '2026-12-31T10:00:00+0300']) {
          expect(pattern.test(value)).toBe(false);
        }
        // The pattern takes February 30, its strict validator does not.
        expect(iso).toBe('@IsISO8601({ strict: true })');
      });
    }
  });

  describe('fieldIntegerDigits', () => {
    it('gives the digits before the point of the decimal(21,2) column of a BigDecimal in SQL', () => {
      expect(fieldIntegerDigits({ fieldType: 'BigDecimal' }, { databaseTypeSql: true })).toBe(19);
    });

    it('gives none for a transient BigDecimal, which has no column', () => {
      expect(fieldIntegerDigits({ fieldType: 'BigDecimal', transient: true }, { databaseTypeSql: true })).toBeUndefined();
      expect(fieldTypeValidators({ fieldType: 'BigDecimal', transient: true }, { databaseTypeSql: true })).toEqual(['@IsNumber()']);
    });

    it('gives none out of SQL nor for another type', () => {
      expect(fieldIntegerDigits({ fieldType: 'BigDecimal' }, { databaseTypeMongodb: true })).toBeUndefined();
      expect(fieldIntegerDigits({ fieldType: 'Long' }, { databaseTypeSql: true })).toBeUndefined();
    });
  });
});
