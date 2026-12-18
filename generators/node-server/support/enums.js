// @ts-check
import { getApplicationEnumInfo } from 'generator-jhipster/generators/base-application/support';

/**
 * An enum of the application as the server exchanges and stores it: by the name of each value, its custom value
 * (`LOW (low_level)`) being only a label of the client. Each value of the TypeScript enum is its name.
 * @param applicationEnum an enum of the application, prepared once for the fields using it
 * @param {string} [clientRootFolder] the client root folder of the entity the enum is written for
 */
export const serverEnumInfo = (applicationEnum, clientRootFolder) => {
  const enumInfo = getApplicationEnumInfo(applicationEnum, clientRootFolder);
  return { ...enumInfo, enumValues: enumInfo.enumValues.map(enumValue => ({ ...enumValue, value: enumValue.name })) };
};

/** The values of the enum of a field as the server stores them: their names. */
export const serverEnumValues = field => field.enumValues.map(({ name }) => name);

/** The enums the fields of an entity use, each one once, with the name of its file: the ones its files import. */
export const entityEnums = entity => {
  const enums = new Map();
  for (const field of entity.fields.filter(field => field.fieldIsEnum)) {
    if (!enums.has(field.fieldType)) enums.set(field.fieldType, { enumName: field.fieldType, enumFileName: field.enumFileName });
  }
  return [...enums.values()];
};
