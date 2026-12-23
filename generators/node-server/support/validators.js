// @ts-check
import { bigDecimalPrecision } from './columns.js';

/** An ISO-8601 duration, like Duration.parse of Java: the pattern of parseDuration (src/common/database/column-transformers.ts). */
const ISO_DURATION = String.raw`/^([-+]?)P(?:([-+]?\d+)D)?(?:T(?:([-+]?\d+)H)?(?:([-+]?\d+)M)?(?:([-+]?)(\d+)(?:[.,](\d{0,9}))?S)?)?$/i`;

/**
 * The class-validator decorators of the type of each field type, like the JSON deserialization of JHipster Spring Boot refuses
 * a value of another type (400), instead of the error of the database or of a column transformer (500): a number, a
 * boolean, a UUID, an ISO-8601 instant, a yyyy-MM-dd date, a HH:mm:ss time or an ISO-8601 duration. A pattern of a type
 * tells it by its context (UNREADABLE), a pattern of the JDL being a validation: a value of another type is a body that
 * is not read, not a validation error (validationException of src/common/errors/problem.exception.ts).
 */
const typeValidators = {
  Integer: ['@IsInt()'],
  Long: ['@IsInt()'],
  Float: ['@IsNumber()'],
  Double: ['@IsNumber()'],
  BigDecimal: ['@IsNumber()'],
  Boolean: ['@IsBoolean()'],
  UUID: ['@IsUUID()'],
  Instant: ['@IsISO8601()'],
  ZonedDateTime: ['@IsISO8601()'],
  LocalDate: [String.raw`@Matches(/^\d{4}-\d{2}-\d{2}$/, UNREADABLE)`, '@IsISO8601({ strict: true })'],
  LocalTime: [String.raw`@Matches(/^\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?$/, UNREADABLE)`],
  Duration: [`@Matches(${ISO_DURATION}, UNREADABLE)`],
};

/** The max length of a String that declares none: the length of the column the relational databases store it in. */
export const DEFAULT_STRING_MAX_LENGTH = 255;

/**
 * Whether a String takes the default max length: one without a maxlength of its own, so that a longer value is a
 * validation error of the field (400) on every database, never the error of a column it does not fit in.
 */
const hasDefaultMaxlength = field =>
  field.fieldType === 'String' && !field.transient && !field.fieldValidateRules?.includes('maxlength') && !field.nodejsColumnType;

/**
 * The digits a field takes before its decimal point, the ones its column stores, else undefined: a BigDecimal stored in a
 * decimal column of a SQL database, like the contract of the backends, a larger value being a validation error (400)
 * instead of a value stored rounded or refused by the database. A transient field has no column.
 * @param {any} field
 * @param {{ databaseTypeSql?: boolean }} [application]
 * @returns {number | undefined}
 */
export const fieldIntegerDigits = (field, application = {}) =>
  application.databaseTypeSql && field.fieldType === 'BigDecimal' && !field.transient
    ? bigDecimalPrecision.precision - bigDecimalPrecision.scale
    : undefined;

/** A binary blob (not a TextBlob): base64 in JSON, like the byte[] of JHipster Spring Boot. */
const isBinaryBlob = field => field.fieldTypeBinary && field.fieldTypeBlobContent !== 'text';

/**
 * The class-validator decorators of the type of a field: none for a text, a TextBlob or an enum (@IsEnum). A binary blob is
 * base64, the text of another value a body that is not read, like Jackson refuses it.
 * @param {any} field
 * @param {{ databaseTypeSql?: boolean }} [application]
 */
export const fieldTypeValidators = (field, application = {}) => {
  if (field.fieldIsEnum) return [];
  if (isBinaryBlob(field)) return ['@IsBase64({}, UNREADABLE)'];
  if (hasDefaultMaxlength(field)) return [`@MaxLength(${DEFAULT_STRING_MAX_LENGTH})`];
  const validators = typeValidators[field.fieldType] ?? [];
  const integerDigits = fieldIntegerDigits(field, application);
  return integerDigits === undefined ? validators : [...validators, `@IntegerDigits(${integerDigits})`];
};

/**
 * The function of the @Transform of a field (src/common/dto/dto-support.ts), applied to its value before the validation: a
 * Long or a BigDecimal given as a text is the number, and a UUID is in lower case, the same value whatever its case.
 */
export const fieldValueTransform = ({ fieldType, jsonTypeNumberOrText }) => {
  if (jsonTypeNumberOrText) return 'numberFromString';
  return fieldType === 'UUID' ? 'lowerCaseUuid' : undefined;
};

/** A value of another type than each validated field type, which its validators refuse: for the tests of the 400. */
const invalidTypeValues = {
  Integer: 'abc',
  Long: 'abc',
  Float: 'abc',
  Double: 'abc',
  BigDecimal: 'abc',
  Boolean: 'yes',
  UUID: 'not-a-uuid',
  Instant: 'not-an-instant',
  ZonedDateTime: 'not-an-instant',
  LocalDate: '2020-13-45',
  LocalTime: 'eight',
  Duration: '1h',
};

/** A value of another type than the field, which its type validators refuse, or undefined for a field without them. */
export const invalidTypeValue = field => {
  if (fieldTypeValidators(field).length === 0) return undefined;
  return isBinaryBlob(field) ? 'not base64!' : invalidTypeValues[field.fieldType];
};

/** The mutations of a relationship, its validation in a request body. */
export const mutateRelationshipValidation = {
  __override__: false,
  /**
   * Whether a body must give the relationship, like the @NotNull and the @NotEmpty of JHipster Spring Boot: a required
   * relationship the entity stores, not a side it does not store (ignored in a body), nor the relationship of a derived
   * id, which the controller checks itself (error.null).
   */
  nodejsRequired: relationship => Boolean(relationship.relationshipRequired && relationship.persistableRelationship && !relationship.id),
};
