// @ts-check
import { migrationKinds } from './migrations.js';

/** The files of the migrations the blueprint writes: the ones of the application, then the ones of the changelogs of the entities. */
const generatedMigration = new RegExp(String.raw`^(?:15702\d{8}-\w+|\d{13,14}-(?:${migrationKinds.join('|')})[A-Z]\w*)$`);

/**
 * The migrations of the developer an orm.config.ts registers, their class and the name of their file: the ones a former
 * version of the blueprint told to add there, moved to the file of the migrations of the developer (custom-migrations.ts)
 * when it is written, orm.config.ts being generated again without them.
 * @param {string} ormConfig the content of the orm.config.ts of the project
 * @returns {{ className: string, fileName: string }[]}
 */
export const registeredCustomMigrations = ormConfig => {
  const importPattern = /^import \{ (\w+) \} from '\.\/migrations\/([^'/]+?)(?:\.[jt]s)?';$/gm;
  const code = ormConfig.replaceAll(/^import .*$|\/\/.*$/gm, '');
  return [...ormConfig.matchAll(importPattern)]
    .map(([, className, fileName]) => ({ className, fileName }))
    .filter(({ className, fileName }) => !generatedMigration.test(fileName) && new RegExp(String.raw`\b${className}\b`).test(code));
};
