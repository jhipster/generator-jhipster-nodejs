import { describe, expect, it } from 'expect-node';

import { fieldIntegerDigits, fieldTypeValidators } from './validators.js';

describe('support - validators', () => {
  describe('fieldTypeValidators', () => {
    it('should validate the length of a readonly text JHipster gives no default max length', () => {
      const field = { fieldType: 'String', readonly: true };
      expect(fieldTypeValidators(field)).toEqual(['@MaxLength(255)']);
      expect(fieldTypeValidators({ ...field, fieldValidateRules: ['maxlength'], fieldValidateRulesMaxlength: 20 })).toEqual([]);
      expect(fieldTypeValidators({ ...field, fieldValidateRules: ['minlength'], fieldValidateRulesMinlength: 300 })).toEqual([]);
      expect(fieldTypeValidators({ ...field, transient: true })).toEqual([]);
      expect(fieldTypeValidators({ fieldType: 'String' })).toEqual([]);
    });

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
