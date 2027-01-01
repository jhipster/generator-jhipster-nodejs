import BaseApplicationGenerator from 'generator-jhipster/generators/base-application';
import {
  CHANGELOGS_CUSTOM_OBJECT,
  changelogsCustomObject,
  getEntityChangelogs,
  isNewEntityChangelog,
} from 'generator-jhipster/generators/base-application/generators/database-changelogs/support';
import { CONTEXT_DATA_APPLICATION_ENTITIES_KEY } from 'generator-jhipster/generators/base-application/support';

import { SERVER_NODEJS_SRC_DIR } from '../../../generator-nodejs-constants.js';
import {
  changedColumnFields,
  changelogChanges,
  changelogMigrations,
  entityRecreations,
  jsonMigration,
  migrationOfFile,
} from '../../support/index.js';

import { fakeDataFiles, migrationFiles } from './files.js';

/**
 * The migrations of the entities of a SQL server, like the incremental Liquibase changelogs of JHipster Spring Boot: the
 * migrations of the changelogs of the entities JHipster records (jhipster:base-application:database-changelogs, the
 * changelogs custom object), a creation AddedEntity and AddedEntityConstraints, an update UpdatedEntity and
 * UpdatedEntityConstraints (see support/migrations.js). A migration is written once: each generation declares every
 * migration it has the data of with override: false, the ones of its own changelogs, recorded in them, and the ones of the
 * creation of an entity no changelog followed, from the entity as it is; the file the project has is kept as it is, the
 * one missing written. A migration it has not the data of (an update, a removal, a creation another changelog followed) is
 * not declared, the generation warning when its file is missing. Every migration the changelogs record is registered. A
 * migration is a JSON file, its operations, which the application runs with src/migrations/support/json-migration.ts: the
 * code running the operations is generated again with the application, a migration written once only being data. A
 * migration a former version of the blueprint wrote as TypeScript, which a database may have run, is kept as it is: not
 * written as JSON, and registered by its class, both recorded in its changelog (nodejsTypescriptMigrations) the first time
 * its file is found, not read again. The creation of an entity has a migration loading its fake data too, unless
 * skipFakeData: the rows of a JSON file of its own, which the application loads with the faker context only (the dev
 * profile). The fields an update adds have one too, giving their values to those rows.
 */
export default class extends BaseApplicationGenerator {
  /** The migrations declared by this generation, written when their file is missing. */
  #migrations = [];

  /** The classes of the migrations of the project a former version of the blueprint wrote as TypeScript, by the name of their file. */
  #typescriptMigrations = new Map();

  constructor(args, options, features) {
    // The changelogs once the entities are prepared: their migrations are written from the entities and their fields.
    super(args, options, { ...features, customObjects: [changelogsCustomObject] });
  }

  async beforeQueue() {
    await this.dependsOnJHipster(':node-server:bootstrap');
  }

  /** The changelogs of the entities, the ones of this generation recorded (see getEntityChangelogs of JHipster). */
  get changelogs() {
    return getEntityChangelogs(this);
  }

  /** The entities of the application with a table of the server, as JHipster prepares them. */
  get #entities() {
    return [...this.getContextData(CONTEXT_DATA_APPLICATION_ENTITIES_KEY, { factory: () => new Map() }).values()];
  }

  get [BaseApplicationGenerator.COMPOSING]() {
    return this.asComposingTaskGroup({
      async composeChangelogs() {
        await this.composeWithJHipster('jhipster:base-application:database-changelogs');
      },
    });
  }

  get [BaseApplicationGenerator.objectPriority(CHANGELOGS_CUSTOM_OBJECT, 'postPreparing')]() {
    return {
      prepareMigrations: ({ changelogs, application }) => {
        const entities = this.#entities;
        // The entities created again after their removal, their migrations run after the one dropping them.
        const recreations = entityRecreations(changelogs);
        // The last changelog of each entity, the changelogs being sorted by date.
        const lastChangelogs = new Map(changelogs.map(changelog => [changelog.entityName, changelog]));
        for (const changelog of changelogs) {
          const recorded = this.getObjectConfig(changelog.name)?.nodejsMigrations;
          // The entity of a creation or an update; a removal has none, its migration written from the entity before it.
          const entity = entities.find(entity => entity.name === changelog.entityName);
          if (!recorded && isNewEntityChangelog(this, changelog)) {
            if (!(entity ?? changelog.previousEntity).skipServer) {
              this.#warnOfChanges(
                changelog,
                entity,
                entities,
                this.#prepareMigrations(changelog, { entity, entities, recreations, application }),
              );
            }
          } else if (
            changelog.operation === 'create' &&
            entity &&
            !entity.skipServer &&
            lastChangelogs.get(changelog.entityName) === changelog
          ) {
            // The creation of an entity no changelog followed, from the entity as it is: the migrations it records, or, for a
            // project the changelogs of which record none (generated before JHipster recorded them, or by a former version of
            // the blueprint, whose migrations are not kept), the ones of the entity, recorded.
            this.#prepareMigrations(changelog, { entity, entities, recreations, recorded, application });
          }
          if (!isNewEntityChangelog(this, changelog)) {
            this.#recordTypescriptMigrations(changelog);
          }
        }
      },
    };
  }

  get [BaseApplicationGenerator.WRITING_OBJECTS]() {
    return this.asWritingObjectsTaskGroup({
      async writeMigrations() {
        for (const migration of this.#migrations) {
          // A migration the project has as TypeScript is the one a database ran: not written again as JSON.
          if (this.#typescriptMigrations.has(migration.fileName)) continue;
          await this.writeFiles({
            sections: migrationFiles,
            context: { nodejsJsonMigrationFileName: migration.fileName, nodejsJsonMigration: jsonMigration(migration) },
          });
          if (migration.fakeData) {
            // The rows of a fake data migration, a file of their own, written once like it.
            await this.writeFiles({
              sections: fakeDataFiles,
              context: { nodejsFakeDataFile: migration.fakeData.file, nodejsFakeData: migration.fakeData.rows },
            });
          }
        }
      },
      warnOfMissingMigrations() {
        // The migrations the changelogs record which this generation has not the data of: a missing one is not written again.
        const declared = new Set(this.#migrations.map(migration => migration.fileName));
        for (const { changelog, fileName } of this.#recordedMigrations()) {
          const file = this.#migrationFile(fileName);
          if (!declared.has(fileName) && !this.#typescriptMigrations.has(fileName) && !this.fs.exists(this.destinationPath(file))) {
            this.log.warn(
              `The migration ${file} of the changelog ${changelog.name} is missing, and the generation cannot write it again, the entity changed since: restore it, the application failing to start without it.`,
            );
          }
        }
      },
    });
  }

  get [BaseApplicationGenerator.POST_WRITING_OBJECTS]() {
    return this.asPostWritingObjectsTaskGroup({
      registerMigrations({ source }) {
        // The migrations every changelog records, the ones of this generation included.
        for (const { fileName } of this.#recordedMigrations()) {
          const className = this.#typescriptMigrations.get(fileName);
          if (className) {
            source.addMigrationToNodeConfig({ fileName, className });
          } else {
            source.addJsonMigrationToNodeConfig({ fileName });
          }
        }
      },
    });
  }

  /** The file of a migration, by its name. */
  #migrationFile(fileName) {
    return `${SERVER_NODEJS_SRC_DIR}/src/migrations/${fileName}.json`;
  }

  /**
   * Finds the migrations of a changelog the project has as TypeScript, the ones it records (nodejsTypescriptMigrations, the
   * class of each file), else the ones of its files, recorded: the class a file exports, its timestamp not always the one of
   * the name of the file, the migrations of an entity created again running after its removal.
   */
  #recordTypescriptMigrations({ name }) {
    const { nodejsMigrations = [], ...changelog } = this.getObjectConfig(name) ?? {};
    let { nodejsTypescriptMigrations } = changelog;
    if (!nodejsTypescriptMigrations) {
      const typescriptFile = fileName => this.destinationPath(`${SERVER_NODEJS_SRC_DIR}/src/migrations/${fileName}.ts`);
      nodejsTypescriptMigrations = Object.fromEntries(
        nodejsMigrations
          .filter(fileName => this.fs.exists(typescriptFile(fileName)))
          .map(fileName => [
            fileName,
            /export class (\w+) implements/.exec(this.fs.read(typescriptFile(fileName)))?.[1] ?? migrationOfFile(fileName).className,
          ]),
      );
      if (Object.keys(nodejsTypescriptMigrations).length === 0) return;
      this.setObjectConfig(name, { ...changelog, nodejsMigrations, nodejsTypescriptMigrations });
    }
    for (const [fileName, className] of Object.entries(nodejsTypescriptMigrations)) {
      this.#typescriptMigrations.set(fileName, className);
    }
  }

  /** The migrations every changelog records (nodejsMigrations), in the order of the changelogs. */
  *#recordedMigrations() {
    for (const changelog of this.changelogs) {
      for (const fileName of this.getObjectConfig(changelog.name)?.nodejsMigrations ?? []) {
        yield { changelog, fileName };
      }
    }
  }

  /**
   * The migrations of a changelog (support/migrations.js), declared with its entity: the ones it records, else every one,
   * recorded in its object (nodejsMigrations), which the next generations register.
   * @param {{ entity: any, entities: any[], recreations: Map<string, string>, recorded?: string[], application: any }} context
   * the entity of the changelog, the entities of the application, the ones created again after their removal
   * (entityRecreations), the migrations the changelog records, and the application
   */
  #prepareMigrations(changelog, { entity, entities, recreations, recorded, application }) {
    const migrations = changelogMigrations(changelog, entity, entities, recreations, application);
    const { name } = changelog;
    const declared = Object.values(migrations).filter(migration => migration && (!recorded || recorded.includes(migration.fileName)));
    this.#migrations.push(...declared);
    if (!recorded) {
      this.setObjectConfig(name, { ...this.getObjectConfig(name), nodejsMigrations: declared.map(migration => migration.fileName) });
    }
    return migrations;
  }

  /**
   * The warnings of a changelog of this generation, of its migrations: the data its removal or its update deletes, the
   * required columns the existing rows have no value of, and the changes of an update the migrations do not migrate, a
   * migration of the developer's own changing the database instead.
   */
  #warnOfChanges(changelog, entity, entities, { nodejsRemovedMigration, ...updateMigrations }) {
    const { entityName, operation } = changelog;
    if (nodejsRemovedMigration) {
      const { tableName, joinTables } = nodejsRemovedMigration;
      this.log.warn(
        `The migration of the removal of the entity ${entityName} drops its table ${tableName}${
          joinTables.length > 0 ? ` and its join tables ${joinTables.join(', ')}` : ''
        }, deleting their data.`,
      );
    } else if (operation === 'update') {
      const { nodejsUpdatedRequiredFieldsMigration: requiredFields } = updateMigrations;
      const changes = Object.values(updateMigrations).flatMap(migration => migration?.changes ?? []);
      const droppedColumns = changes.flatMap(({ dropColumn }) => dropColumn?.columns.map(({ name }) => name) ?? []);
      const droppedJoinTables = changes.flatMap(({ dropTable }) => dropTable?.tableName ?? []);
      const dropped = [
        droppedColumns.length > 0 && `the columns ${droppedColumns.join(', ')} of its table ${entity.entityTableName}`,
        droppedJoinTables.length > 0 && `its join tables ${droppedJoinTables.join(', ')}`,
      ].filter(Boolean);
      if (dropped.length > 0) {
        this.log.warn(`The migrations of the update of the entity ${entityName} drop ${dropped.join(' and ')}, deleting their data.`);
      }
      if (requiredFields?.columnsToFill.length > 0) {
        this.log.warn(
          `The required columns ${requiredFields.columnsToFill.join(', ')} of ${entity.entityTableName} may have no value in its existing rows: fill them before the migration ${requiredFields.fileName}, by hand or with a migration of your own whose class name ends with ${requiredFields.timestamp - 100}. The application does not start while a row has none.`,
        );
      }
      const notMigrated = [
        ...changedColumnFields(changelog).map(field => `the field ${field}`),
        ...changelogChanges(changelog, entity, entities).optionalRelationships.map(
          ({ relationshipName }) => `the relationship ${relationshipName}`,
        ),
        // The microservice of an entity is not of its table.
        ...(changelog.changedProperties ?? [])
          .filter(property => property !== 'microserviceName')
          .map(property => `the ${property} of the entity`),
      ];
      if (notMigrated.length > 0) {
        this.log.warn(
          `The migrations of the entity ${entityName} do not migrate ${notMigrated.join(', ')}, changed: change the table ${
            entity.entityTableName
          } with a migration of your own (npm run typeorm:migration:generate).`,
        );
      }
    }
  }
}
