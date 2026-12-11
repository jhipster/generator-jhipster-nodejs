import { SERVER_NODEJS_SRC_DIR } from '../../../generator-nodejs-constants.js';

const SERVER_NODEJS_DIR = `${SERVER_NODEJS_SRC_DIR}/`;

/**
 * A JSON migration of a changelog, src/migrations/<fileName>.json, written once: declared at each generation with
 * override: false, the file the project has is kept as it is (and marked written once by JHipster), the one missing written.
 */
export const migrationFiles = {
  migration: [
    {
      path: SERVER_NODEJS_DIR,
      renameTo: data => `${SERVER_NODEJS_DIR}src/migrations/${data.nodejsJsonMigrationFileName}.json`,
      templates: [{ file: 'src/migrations/_migration_.json', override: false }],
    },
  ],
};

/** The rows of a fake data migration, src/migrations/fake-data/<file>.json, written once like its migration. */
export const fakeDataFiles = {
  fakeData: [
    {
      path: SERVER_NODEJS_DIR,
      renameTo: data => `${SERVER_NODEJS_DIR}src/migrations/${data.nodejsFakeDataFile}`,
      templates: [{ file: 'src/migrations/fake-data/_fakeData_.json', override: false }],
    },
  ],
};
