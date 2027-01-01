import { TEMPLATES_WEBAPP_SOURCES_DIR } from 'generator-jhipster';
import BaseApplicationGenerator from 'generator-jhipster/generators/base-application';
import { getEnumReferencesToWrite } from 'generator-jhipster/generators/base-application/support';
import { createNeedleCallback } from 'generator-jhipster/generators/base-core/support';
import { getInitialUsersCredentials } from 'generator-jhipster/generators/common/support';
import { createKeyStore, formatDocAsApiDescription, formatDocAsJavaDoc } from 'generator-jhipster/generators/java/support';
import { checkRequiredReadOnlyFields } from 'generator-jhipster/generators/server/support';
import { createBase64Secret, createReproducibleBase64Secret, mutateData, mutateDefaults } from 'generator-jhipster/utils';

import { SERVER_NODEJS_SRC_DIR } from '../generator-nodejs-constants.js';

import { entityFiles } from './entity-files.js';
import { criteriaFiles, readOnlyRecordsFiles, serverFiles } from './files.js';
import {
  MIGRATION_TIMESTAMP_OFFSET,
  addYamlProperties,
  columnTransformer,
  commentMergedProperties,
  createClassListNeedleCallback,
  entityRoles,
  fieldColumnOptions,
  fieldColumnTypeImports,
  fieldIntegerDigits,
  fieldTypeValidators,
  fieldValueTransform,
  getDatabasePort,
  getNodeDevDatabaseType,
  givenUuidColumns,
  hasRuntimeColumnTypes,
  insertSortedImport,
  invalidTypeValue,
  joinTable,
  mutateCriteria,
  mutateEntityPaths,
  mutateRelatedValues,
  mutateRelationOptions,
  mutateRelationshipValidation,
  mutateRequiredReference,
  mutateTestSamples,
  nodejsPathRules,
  primaryKeyColumn,
  relatedEntityReaders,
  rootPackageJsonOfWorkspace,
  thymeleafMailToHandlebars,
  toOneSortExample,
  typescriptColumnType,
  userAuthorityJoinTable,
} from './support/index.js';

/** The time the end-to-end tests wait for the server, like the WAIT_TIMEOUT of java:server, which JHipster does not export. */
const WAIT_TIMEOUT = 3 * 60000;

/**
 * The script the end-to-end tests wait for the server with, like the one of java:server: for a microservice through its
 * gateway, which their microfrontend runs against (its own port is not published by a docker-compose deployment), for
 * the other applications on their own port; longer for a gateway and with OAuth2. With e2eTls, ci:e2e:run sets
 * E2E_SERVER_PROTOCOL to https, the packaged server started with its tls profile.
 */
const serverAwaitScript = application => {
  let waitTimeout = WAIT_TIMEOUT * (application.applicationTypeGateway ? 2 : 1);
  waitTimeout = application.authenticationTypeOauth2 ? waitTimeout * 2 : waitTimeout;

  const protocol = application.e2eTls ? '${E2E_SERVER_PROTOCOL:-http}' : 'http';
  const endpoint = application.applicationTypeMicroservice
    ? `http-get://127.0.0.1:${application.gatewayServerPort}/${application.endpointPrefix}/management/health/readiness`
    : `${protocol}-get://127.0.0.1:$npm_package_config_backend_port/management/health`;
  return `echo "Waiting for server at port $npm_package_config_backend_port to start" && wait-on -t ${waitTimeout} ${endpoint} && echo "Server at port $npm_package_config_backend_port started"`;
};

const fieldTypes = {
  Boolean: 'boolean',
  Integer: 'number',
  Long: 'number',
  Float: 'number',
  Double: 'number',
  BigDecimal: 'number',
  String: 'string',
  UUID: 'string',
  // Without a column type, TypeORM gives a Date the date-time type of the database in use.
  Instant: 'Date',
  ZonedDateTime: 'Date',
  // The values of the JSON of JHipster Spring Boot: yyyy-MM-dd, HH:mm:ss, ISO-8601 (PT1H30M), base64 or text.
  LocalDate: 'string',
  LocalTime: 'string',
  Duration: 'string',
  'byte[]': 'string',
};

const dbTypes = {
  Boolean: 'boolean',
  Integer: 'integer',
  Long: 'bigint',
  Float: 'float',
  Double: 'double precision',
  BigDecimal: 'decimal',
  LocalDate: 'date',
  LocalTime: 'time',
  // The nanoseconds of the duration, like the bigint column of JHipster Spring Boot (the duration transformer).
  Duration: 'bigint',
  AnyBlob: 'blob',
  ImageBlob: 'blob',
  Blob: 'blob',
  TextBlob: 'blob',
  'byte[]': 'blob',
};

/**
 * Column types replacing the ones of dbTypes for a prodDatabaseType: the entities are shared by the prod database and by
 * better-sqlite3 (dev and test), so a type must be supported by TypeORM for both drivers. An undefined type omits it,
 * TypeORM then gives the type of the database for the TypeScript type (Boolean: bit on SQL Server, number on Oracle).
 * A byte[] field is an ImageBlob or an AnyBlob, a TextBlob is a byte[] field with a text content.
 */
const prodDatabaseColumnTypes = {
  // bytea is not a SQLite type: the blobs are kept as text, like the base64 strings the API exchanges.
  postgresql: { 'byte[]': 'text', TextBlob: 'text' },
  // SQL Server has no boolean type, and neither bit nor its binary types are SQLite ones.
  mssql: { Boolean: undefined, 'byte[]': 'text', TextBlob: 'text' },
  // Oracle has neither boolean nor bigint (integer is NUMBER(38)), nor a time type.
  oracle: { Boolean: undefined, Long: 'integer', Duration: 'integer', LocalTime: 'varchar', TextBlob: 'clob' },
  // A text, a longtext on MySQL and MariaDB at runtime like the blobs a longblob (src/common/database/column-types.ts).
  mysql: { TextBlob: 'text' },
  mariadb: { TextBlob: 'text' },
};

/** Enum column types by prodDatabaseType, simple-enum otherwise: Oracle has no simple-enum. */
const enumColumnTypes = {
  postgresql: 'varchar',
  oracle: 'varchar',
};

const databaseDrivers = {
  mongodb: 'mongodb',
  mysql: 'mysql2',
  // TypeORM connects to MariaDB with the MySQL driver.
  mariadb: 'mysql2',
  postgresql: 'pg',
  oracle: 'oracledb',
  mssql: 'mssql',
  sqlite: 'better-sqlite3',
};

const databaseDevDrivers = {
  mongodb: 'mongodb-memory-server',
  mysql: 'better-sqlite3',
  mariadb: 'better-sqlite3',
  postgresql: 'better-sqlite3',
  oracle: 'better-sqlite3',
  mssql: 'better-sqlite3',
  sqlite: 'better-sqlite3',
};

export default class extends BaseApplicationGenerator {
  constructor(args, options, features) {
    // The content type of a blob is a field of its own, the <field>ContentType String field JHipster gives next to the blob,
    // written like any field: the column, the property of the entity and of the DTO, its validation and its fake data,
    // like JHipster Spring Boot.
    super(args, options, { ...features, contentTypeFields: true });
  }

  async beforeQueue() {
    await this.dependsOnJHipster(':node-server:bootstrap');
    await this.dependsOnJHipster('server');
    // The database preparation of JHipster (the columnRequired of the relationships, among others), composed before the
    // server like the bootstrap of the server of JHipster composes it, so its tasks of a priority run first.
    await this.dependsOnJHipster('jhipster:base-application:database-bootstrap');
  }

  get [BaseApplicationGenerator.CONFIGURING]() {
    return this.asConfiguringTaskGroup({
      async configuringTemplateTask() {
        const { prodDatabaseType, databaseType } = this.jhipsterConfigWithDefaults;
        if (!['sql', 'mongodb'].includes(databaseType)) {
          throw new Error(
            `The database type ${databaseType} is not supported by the JHipster NodeJS blueprint: use sql (with prodDatabaseType mysql, mariadb, postgresql, mssql, oracle or sqlite) or mongodb.`,
          );
        }
        const databaseTypeMongodb = (prodDatabaseType ?? databaseType) === 'mongodb';
        this.jhipsterConfig.databaseType = databaseTypeMongodb ? 'mongodb' : 'sql';
        if (databaseTypeMongodb) {
          this.jhipsterConfig.prodDatabaseType = 'mongodb';
        }
      },
      sqliteDevDatabase() {
        // The embedded development database of the NodeJS server is SQLite, not the H2 of JHipster Spring Boot: the H2
        // database of an application is migrated to SQLite, on disk or in memory like it.
        const sqliteDevDatabaseTypes = { h2Disk: 'sqlite', h2Memory: 'sqliteMemory' };
        const { devDatabaseType } = this.jhipsterConfig;
        if (sqliteDevDatabaseTypes[devDatabaseType]) {
          this.log.info(`The development database ${devDatabaseType} migrated to ${sqliteDevDatabaseTypes[devDatabaseType]}.`);
          this.jhipsterConfig.devDatabaseType = sqliteDevDatabaseTypes[devDatabaseType];
        }
      },
      unsupportedOptions() {
        // Options of JHipster the NodeJS server does not implement: refused like the database types, instead of
        // generating an application without what they ask for. The configuration as given, as the defaults of
        // JHipster's spring-boot generator (cacheProvider ehcache) apply to every application.
        const config = this.jhipsterConfig;
        const enabled = value => value !== undefined && value !== null && value !== false && value !== 'no';
        const unsupported = [
          ...['searchEngine', 'cacheProvider', 'websocket', 'messageBroker']
            .filter(option => enabled(config[option]))
            .map(option => `${option} ${config[option]}`),
          // The sessions of the users of the application, like JHipster Spring Boot, in a monolith with its user management.
          ...(config.authenticationType === 'session' && (config.applicationType ?? 'monolith') !== 'monolith'
            ? [`authenticationType session of a ${config.applicationType} (use jwt or oauth2)`]
            : []),
          ...(config.authenticationType === 'session' && config.skipUserManagement
            ? ['authenticationType session with skipUserManagement']
            : []),
          ...(config.reactive ? ['reactive'] : []),
        ];
        if (unsupported.length > 0) {
          throw new Error(`The JHipster NodeJS blueprint does not support ${unsupported.join(', ')}.`);
        }
      },
      jwtSecretKey() {
        // JHipster's spring-boot generator, which this blueprint replaces, creates the secret shared with JHipster's
        // Spring Boot applications.
        if (this.jhipsterConfigWithDefaults.authenticationType === 'jwt' && this.jhipsterConfig.jwtSecretKey === undefined) {
          const { creationTimestamp } = this.jhipsterConfig;
          // With --reproducible-secrets, derived from the creation timestamp like JHipster Spring Boot: the same
          // application gives the same secret.
          this.jhipsterConfig.jwtSecretKey =
            this.options.reproducibleSecrets && creationTimestamp
              ? createReproducibleBase64Secret(creationTimestamp, 'jwtSecretKey', 64)
              : createBase64Secret(64, this.options.reproducibleTests);
        }
      },
    });
  }

  get [BaseApplicationGenerator.COMPOSING]() {
    return this.asComposingTaskGroup({
      async composingTemplateTask() {
        // The docker compose files of the application and of its services, without skipDocker.
        if (!this.blueprintConfig.skipDocker) {
          await this.composeWithJHipster('docker');
        }
      },
      async composeMigrations() {
        // The migrations of the entities of a SQL database, from their changelogs, like the incremental Liquibase changelogs.
        if (this.jhipsterConfigWithDefaults.databaseType === 'sql') {
          await this.composeWithJHipster(':node-server:migrations');
        }
      },
      async composeLanguages() {
        // Like the spring-boot generator: the languages of the application to generate (languagesToGenerate), the server
        // messages of server:i18n among them, without a client composing it.
        if (this.jhipsterConfigWithDefaults.enableTranslation) {
          await this.composeWithJHipster('languages');
        }
      },
      async composingServerI18n() {
        // The messages of the account mails, written to the serverI18nDir of the application (common:bootstrap), the
        // default ones without translation too. The languages generator composes it for the languages command.
        if (this.jhipsterConfigWithDefaults.skipUserManagement) return;
        await this.composeWithJHipster('jhipster:server:i18n');
      },
    });
  }

  get [BaseApplicationGenerator.LOADING]() {
    return this.asLoadingTaskGroup({
      async loadingTemplateTask({ application }) {
        application.nodeServerDependencies = {};
        this.loadNodeDependenciesFromPackageJson(application.nodeServerDependencies, this.templatePath('../resources/package.json'));
      },
    });
  }

  get [BaseApplicationGenerator.PREPARING]() {
    return this.asPreparingTaskGroup({
      refuseSyncUserWithIdp({ application }) {
        // With OAuth2 the users are the ones of the identity provider, the backend keeps none of them, by design.
        if (application.syncUserWithIdp) {
          throw new Error(
            'With OAuth2 the users are the ones of the identity provider, by design the backend keeps none of them: the JHipster NodeJS blueprint does not support syncUserWithIdp.',
          );
        }
      },
      migrations({ applicationDefaults }) {
        applicationDefaults({
          __override__: false,
          // The offset of the timestamps of the migrations of the developers (see support/migrations.js).
          nodejsMigrationTimestampOffset: MIGRATION_TIMESTAMP_OFFSET,
        });
      },
      clientAppName({ applicationDefaults }) {
        applicationDefaults({
          __override__: false,
          // The name of the alert headers and of their translation keys (jhipster.clientApp.name), like JHipster Spring
          // Boot: the frontendAppName of the client, else, without a client, its default, the camelized base name.
          nodejsClientAppName: ({ skipClient, frontendAppName, camelizedBaseName }) => (skipClient ? camelizedBaseName : frontendAppName),
        });
      },
      pathRules({ applicationDefaults }) {
        applicationDefaults({
          __override__: false,
          // The access rules of the paths, like the SecurityConfiguration of JHipster Spring Boot (see support/path-rules.js).
          nodejsPathRules,
        });
      },
      mail({ applicationDefaults }) {
        applicationDefaults({
          __override__: false,
          // The mail module (src/mail): the account mails of the user management, or the mails of a blueprint that sets it,
          // like one giving the MailSettingsProvider of a global module. Read from the writing on.
          nodejsMail: ({ generateUserManagement }) => generateUserManagement,
        });
      },
      rateLimit({ applicationDefaults }) {
        applicationDefaults({
          __override__: false,
          // The routes limited by client address (src/auth/rate-limit.ts): the ones that log in or take a password or a key,
          // the login of a JWT or session application, the registration and the account of the user management.
          nodejsRateLimit: ({
            authenticationTypeJwt,
            authenticationTypeSession,
            generateBuiltInUserEntity,
            generateUserManagement,
            generateUserRegistration,
          }) =>
            Boolean(
              (authenticationTypeJwt && generateBuiltInUserEntity) ||
              authenticationTypeSession ||
              generateUserManagement ||
              generateUserRegistration,
            ),
        });
      },
      passwords({ applicationDefaults }) {
        applicationDefaults({
          __override__: false,
          // The bcrypt rounds of the passwords of the users: the property of the JWT applications, kept, else the one of
          // the session applications.
          nodejsPasswordRoundsProperty: ({ authenticationTypeJwt }) =>
            authenticationTypeJwt
              ? 'jhipster.security.authentication.jwt.hash-salt-or-rounds'
              : 'jhipster.security.authentication.hash-salt-or-rounds',
        });
      },
      drivers({ applicationDefaults }) {
        applicationDefaults({
          __override__: false,
          nodeProdDatabaseDriver: ({ databaseType, prodDatabaseType = databaseType }) => databaseDrivers[prodDatabaseType],
          nodeDevDatabaseDriver: ({ databaseType, prodDatabaseType = databaseType }) => databaseDevDrivers[prodDatabaseType],
          // The type of TypeORM: postgres for PostgreSQL, better-sqlite3 for SQLite.
          nodeProdDatabaseType: ({ databaseType, prodDatabaseType = databaseType }) =>
            ({ postgresql: 'postgres', sqlite: 'better-sqlite3' })[prodDatabaseType] ?? prodDatabaseType,
          nodeDevDatabaseType: getNodeDevDatabaseType,
          // SQLite as the production database: a file the server opens, without a database server, by default in the
          // folder the server runs in.
          prodDatabaseTypeSqlite: ({ prodDatabaseType }) => prodDatabaseType === 'sqlite',
          nodeProdSqliteDatabase: ({ lowercaseBaseName }) => `${lowercaseBaseName}.sqlite`,
          // The SQLite development database: in memory for sqliteMemory, else a file of the temporary folder of the
          // application, at its root, from the server folder the server runs in.
          nodeDevSqliteDatabase: ({ devDatabaseType, nodeServerRootDir, temporaryDir }) =>
            devDatabaseType === 'sqliteMemory' ? ':memory:' : `${this.relativeDir(nodeServerRootDir, temporaryDir)}db/sqlite-dev-db.sql`,
          nodeDatabasePort: getDatabasePort,
          nodejsRuntimeColumnTypes: hasRuntimeColumnTypes,
        });
      },
      async source({ application, source }) {
        const { nodeServerRootDir } = application;
        // An import of orm.config.ts at its sorted place, else at the needle (see insertSortedImport).
        const addOrmConfigImport = importLine =>
          function (content, filePath) {
            return (
              insertSortedImport(content, importLine) ??
              createNeedleCallback({ needle: 'add-entity-to-ormconfig-imports', contentToAdd: importLine }).call(this, content, filePath)
            );
          };
        source.addMigrationToNodeConfig = ({ className, fileName }) =>
          this.editFile(
            `${nodeServerRootDir}src/orm.config.ts`,
            addOrmConfigImport(`import { ${className} } from './migrations/${fileName}.ts';`),
            createClassListNeedleCallback({ needle: 'add-migration-to-ormconfig-migrations', className }),
          );
        // A JSON migration of src/migrations, the one of a changelog of an entity, run by the jsonMigration of
        // src/migrations/support/json-migration.ts, which reads it.
        source.addJsonMigrationToNodeConfig = ({ fileName }) =>
          this.editFile(
            `${nodeServerRootDir}src/orm.config.ts`,
            addOrmConfigImport("import { jsonMigration } from './migrations/support/json-migration.ts';"),
            createNeedleCallback({
              needle: 'add-migration-to-ormconfig-migrations',
              contentToAdd: `jsonMigration('${fileName}'),`,
            }),
          );
        // A module imported by the application module, like the module of an entity or a global module of a blueprint:
        // moduleClass, of modulePath (from src/, like entities/foo/foo.module.ts).
        source.addModuleToAppModule = ({ moduleClass, modulePath }) =>
          this.editFile(
            `${nodeServerRootDir}src/app.module.ts`,
            createNeedleCallback({
              needle: 'jhipster-needle-add-module-to-main-import',
              contentToAdd: `import { ${moduleClass} } from './${modulePath}';`,
            }),
            createClassListNeedleCallback({ needle: 'jhipster-needle-add-module-to-main', className: moduleClass }),
          );
        // Code of src/main.ts run once the server listens, app (the application) and listeningPort (its port) in scope,
        // with the import it needs.
        source.addMainListeningCode = ({ importStatement, code }) =>
          this.editFile(
            `${nodeServerRootDir}src/main.ts`,
            createNeedleCallback({ needle: 'jhipster-needle-add-main-import', contentToAdd: importStatement }),
            createNeedleCallback({ needle: 'jhipster-needle-add-main-listening', contentToAdd: code }),
          );
        // Properties merged into the configuration of a profile, src/config/application-<profile>.yml, of every profile
        // (src/config/application.yml) without one: comment is written before the first of them, when it is a new one.
        source.addNodeConfig = ({ profile, config, comment }) => {
          const file = `${nodeServerRootDir}src/config/application${profile ? `-${profile}` : ''}.yml`;
          if (!this.existsDestination(file)) {
            throw new Error(`Unable to add properties to ${file}: the server has no configuration of the profile ${profile ?? 'default'}.`);
          }
          // Written as text, the other lines and their comments kept: else merged as a YAML document.
          const current = this.readDestination(file).toString();
          const content = addYamlProperties(current, config, comment);
          if (content === undefined) {
            this.mergeDestinationYaml(file, config);
            this.editFile(file, merged => commentMergedProperties(merged, current, config, comment));
          } else {
            this.writeDestination(file, content);
          }
        };
      },
      async preparing({ application }) {
        application.typeormRelationsSupport = !application.databaseTypeMongodb;
      },
    });
  }

  get [BaseApplicationGenerator.LOADING_ENTITIES]() {
    return this.asLoadingEntitiesTaskGroup({
      async loadingEntitiesTemplateTask({ entitiesToLoad }) {
        for (const entity of entitiesToLoad) {
          entity.entityBootstrap.dto = true;
        }
      },
    });
  }

  get [BaseApplicationGenerator.CONFIGURING_EACH_ENTITY]() {
    return this.asConfiguringEachEntityTaskGroup({
      configureFiltering({ application, entityName, entityConfig }) {
        // Like JHipster Spring Boot, the filtering of the lists needs a SQL database.
        if (entityConfig.jpaMetamodelFiltering && application.databaseType !== 'sql') {
          this.log.warn(`The filtering of ${entityName} needs a SQL database, disabling it.`);
          entityConfig.jpaMetamodelFiltering = false;
        }
      },
    });
  }

  get [BaseApplicationGenerator.PREPARING_EACH_ENTITY]() {
    return this.asPreparingEachEntityTaskGroup({
      prepareLayers({ entityDefaults }) {
        // The layers of the entity, like the java domain and spring-boot generators of JHipster: an entity of the JDL, or a
        // built-in entity a blueprint loads, gets them all. User and Authority get none, their files of src/users written
        // by the server: the generator-jhipster declaring their layers declares them so, the ones before not.
        const layer = ({ builtInUser, builtInAuthority }) => !builtInUser && !builtInAuthority;
        entityDefaults({ __override__: false, entityDomainLayer: layer, entityPersistenceLayer: layer, entityRestLayer: layer });
      },
      prepareEntityDocumentation({ entityDefaults }) {
        // The documentation of the JDL, like JHipster Spring Boot.
        entityDefaults({
          __override__: false,
          entityJavadoc: ({ documentation }) => (documentation ? formatDocAsJavaDoc(documentation) : ''),
        });
      },
      prepareMappedByRelationships({ entityDefaults }) {
        entityDefaults({
          // The relationships the other entity stores (its join column or its join table), never stored from this entity,
          // like the mappedBy side of JHipster Spring Boot: the complement of the persistableRelationships of JHipster,
          // delayed until the relationships are prepared.
          nodejsMappedByRelationships: ({ relationships }, { delayMarker }) =>
            delayMarker ?? relationships.filter(relationship => !relationship.persistableRelationship),
        });
      },
      prepareEntityPaths({ entityDefaults }) {
        // The files of the entity in its feature module (support/entity-paths.js).
        entityDefaults(mutateEntityPaths);
      },
      prepareCriteria({ application, entityDefaults }) {
        // The properties the lists of the entity filter on, with filter (support/criteria.js).
        entityDefaults(mutateCriteria(application));
      },
    });
  }

  get [BaseApplicationGenerator.PREPARING_EACH_ENTITY_RELATIONSHIP]() {
    return this.asPreparingEachEntityRelationshipTaskGroup({
      prepareRelationOptions({ relationshipDefaults }) {
        relationshipDefaults(mutateRelationOptions);
      },
      prepareRelationshipValidation({ relationshipDefaults }) {
        // Whether a body must give the relationship (support/validators.js).
        relationshipDefaults(mutateRelationshipValidation);
      },
      prepareRelationshipDocumentation({ relationshipDefaults }) {
        relationshipDefaults({
          __override__: false,
          relationshipJavadoc: ({ documentation }) => (documentation ? formatDocAsJavaDoc(documentation, 2) : undefined),
          relationshipApiDescription: ({ documentation }) => (documentation ? formatDocAsApiDescription(documentation) : undefined),
        });
      },
      prepareRequiredReference({ relationshipDefaults }) {
        // The reference of a required relationship in the mocked controller tests (support/test-samples.js).
        relationshipDefaults(mutateRequiredReference);
      },
    });
  }

  get [BaseApplicationGenerator.PREPARING_EACH_ENTITY_FIELD]() {
    return this.asPreparingEachEntityFieldTaskGroup({
      async preparingEachEntityTemplateTask({ application, field }) {
        const { fieldType } = field;
        if (field.skipServer) return;

        if (field.fieldValues) {
          mutateData(field, {
            __override__: true,
            nodejsFieldType: fieldType,
            nodejsColumnType: enumColumnTypes[application.prodDatabaseType] ?? 'simple-enum',
          });
        } else {
          const columnTypes = { ...dbTypes, ...prodDatabaseColumnTypes[application.prodDatabaseType] };
          const nodejsColumnType = columnTypes[field.fieldTypeBlobContent === 'text' ? 'TextBlob' : fieldType];
          mutateData(field, {
            __override__: true,
            nodejsFieldType: fieldTypes[fieldType] ?? 'any',
            nodejsColumnType,
            nodejsColumnTransformer: application.databaseTypeSql ? columnTransformer({ fieldType, nodejsColumnType }) : undefined,
          });
        }
        mutateData(field, {
          __override__: true,
          // The documentation of the JDL, like JHipster Spring Boot.
          fieldJavadoc: field.documentation ? formatDocAsJavaDoc(field.documentation, 2) : undefined,
          nodejsColumnOptions: fieldColumnOptions(field, application),
          nodejsColumnTypeImports: fieldColumnTypeImports(field, application),
          // The digits a BigDecimal takes before its decimal point, the ones of its column (support/validators.js).
          nodejsIntegerDigits: fieldIntegerDigits(field, application),
          nodejsTypeValidators: fieldTypeValidators(field, application),
          nodejsValueTransform: fieldValueTransform(field),
          nodejsInvalidTypeValue: invalidTypeValue(field),
        });
        // The fake value of the field as the API exchanges it, generated when a template calls it (after its faker seed).
      },
    });
  }

  get [BaseApplicationGenerator.POST_PREPARING_EACH_ENTITY]() {
    return this.asPostPreparingEachEntityTaskGroup({
      prepareEntityAuthorities({ entity }) {
        // The roles of the endpoints of the entity (support/entity-authorities.js), once JHipster prepared its authorities.
        mutateDefaults(entity, entityRoles(entity));
      },
      prepareUpdatableEntity({ entity }) {
        // Whether the REST API updates the entity: like the reference application, a read-only one has no method that writes.
        mutateDefaults(entity, { nodejsUpdatable: !entity.readOnly && entity.updatableEntity });
      },
      skipBrowserCreationTests({ entity }) {
        // The browser tests (Cypress, Playwright) create the records of the required relationships by the REST API, which
        // has no POST for a read-only entity.
        if (entity.requiredRelationships?.some(({ otherEntity }) => otherEntity.readOnly)) {
          mutateData(entity, { __override__: true, e2eSkipCreateTest: true });
        }
      },
      prepareOracleTexts({ application, entity }) {
        // Oracle sorts by no long text (CLOB).
        if (!application.prodDatabaseTypeOracle) return;
        for (const field of entity.fields.filter(field => field.fieldTypeBlobContent === 'text')) {
          mutateData(field, { __override__: true, fieldSupportsSortBy: false });
        }
      },
      checkReadOnlyFields({ entity }) {
        // The fields read only in the REST API (restAccessReadOnly of JHipster): the create ignores their values and the updates
        // keep the stored ones, so a required one could never be filled.
        checkRequiredReadOnlyFields(entity);
      },
      prepareTestSamples({ application, entity }) {
        // The values of the related record of the relationship tests (support/api-fake-data.js), then the test samples of the
        // entity and the ones its database end-to-end tests read (support/test-samples.js), once JHipster told the fields read
        // only in the REST API, which they do not send.
        for (const relationship of entity.relationships) {
          mutateDefaults(relationship, mutateRelatedValues(entity));
        }
        mutateDefaults(entity, mutateTestSamples(application));
      },
      prepareRelatedEntityReaders({ entity }) {
        // The readers of the entity who cannot read a related one, told, the related record restricted for them
        // (support/entity-authorities.js).
        for (const relationship of entity.relationships) {
          mutateDefaults(relationship, relatedEntityReaders(entity, relationship));
        }
      },
      warnOfRelatedEntityReaders({ entity }) {
        if (entity.skipServer || !entity.entityRestLayer) return;
        // The responses give the relationships the entity stores only.
        for (const relationship of entity.persistableRelationships.filter(
          ({ readersWithoutRelatedEntity }) => readersWithoutRelatedEntity,
        )) {
          const { otherEntity, readersWithoutRelatedEntity: readers } = relationship;
          const shown = `the ${relationship.relatedEntityJsonProperties.join(' and the ')}`;
          const restricted = relationship.relatedEntityRestricted || entity.dtoMapstruct;
          this.log.warn(
            `Entity ${entity.name} returns ${restricted ? `only ${shown} of` : 'all of'} its ${relationship.relationshipName} relationship to ${readers}, who cannot read the entity ${otherEntity.name}${restricted ? `: ${shown} may be private too` : ''}. To let them read it, add them to the @EntityReadAuthority of ${otherEntity.name}; not to return it, restrict who reads ${entity.name} or remove the relationship.`,
          );
        }
      },
    });
  }

  get [BaseApplicationGenerator.POST_PREPARING]() {
    return this.asPostPreparingTaskGroup({
      packageJsonScripts({ application }) {
        // The scripts of the root package.json, written by javascript-simple-application: a script already set, by a
        // blueprint composing this one at preparing, is kept, and one changes or removes any of them at default.
        const { clientPackageManager: npm, clientFrameworkAny } = application;
        const e2eTests = (application.testFrameworks ?? []).some(testFramework => ['cypress', 'playwright'].includes(testFramework));
        mutateDefaults(application.packageJsonScripts, {
          'backend:start': `${npm} run start:server`,
          build: clientFrameworkAny ? `${npm} run build -w server && ${npm} run build -w client` : `${npm} run build -w server`,
          'build:app': `${npm} run build -w server`,
          lint: `${npm} run lint --workspaces`,
          'lint:fix': `${npm} run lint:fix --workspaces`,
          start: clientFrameworkAny
            ? 'concurrently -k -s first -n application,client -c red,green npm:start:server npm:start:client'
            : `${npm} run start:server`,
          'start:server': `${npm} run start -w server`,
          'test:server': `${npm} test -w server`,
          'test:server:coverage': `${npm} run test:cov -w server`,
          'test:server:e2e': `${npm} run test:e2e -w server`,
          test: `${npm} test --workspaces`,
          ...(clientFrameworkAny
            ? {
                'app:start': `${npm} run build && BACKEND_ENV=dev ${npm} run start:prod -w server`,
                'ci:e2e:package': `${npm} run build`,
                ...(e2eTests ? { e2e: `${npm} run e2e -w client` } : {}),
                'ci:e2e:server:start': `BACKEND_ENV=test ${npm} run start:prod -w server`,
                'ci:server:await': serverAwaitScript(application),
                'start:client': `${npm} run start -w client`,
                'test:client': `${npm} test -w client`,
              }
            : {}),
        });
      },
    });
  }

  get [BaseApplicationGenerator.DEFAULT]() {
    return this.asDefaultTaskGroup({
      prepareTestCredentials({ application }) {
        // The administrator the end-to-end tests of the server log in with, one of the initial users in the test profile.
        // The test profile activates the secret-samples one (its group in application.yml): the access of both, in their order.
        const initialUsers = application.initialUsers.map(({ profiles = {}, ...initialUser }) => ({
          ...initialUser,
          profiles: {
            test: Object.entries(profiles)
              .filter(([profile]) => ['test', 'secret-samples'].includes(profile))
              .reduce(
                (values, [, access]) => ({
                  ...values,
                  ...(access.password || access.passwordHash ? { password: undefined, passwordHash: undefined } : {}),
                  ...access,
                }),
                {},
              ),
          },
        }));
        const { defaultAdminUsername: username, defaultAdminPassword: password } = getInitialUsersCredentials(initialUsers, application, {
          loginProfiles: ['test'],
        });
        application.nodejsTestAdmin = username
          ? { username, password, email: application.initialUsers.find(({ login }) => login === username).email }
          : undefined;
      },
      prepareColumnTransformers({ application, entities }) {
        // The transformers the columns of an entity use, imported by its entity.
        for (const entity of entities.filter(entity => !entity.skipServer)) {
          // The enums of the fields of the entity, imported by its entity and its DTO.
          entity.nodejsEnums = [...new Set(entity.fields.map(field => field.enum).filter(Boolean))];
          entity.nodejsColumnTransformers = [...new Set(entity.fields.map(field => field.nodejsColumnTransformer).filter(Boolean))];
          // The helpers of the column types chosen at runtime the columns of an entity use.
          entity.nodejsColumnTypeImports = [...new Set(entity.fields.flatMap(field => field.nodejsColumnTypeImports ?? []))];
          entity.nodejsAnyNotSortableField =
            // The columns the lists of JHipster do not sort by (fieldSupportsSortBy), marked @NotSortable.
            entity.fields.some(field => !field.id && !field.fieldSupportsSortBy) ||
            entity.relationships.some(
              relationship => (relationship.notSortable || relationship.relatedEntityRestricted) && !relationship.collection,
            );
          // The sort by a column of a relationship to one the tests make.
          entity.nodejsSortExample = application.databaseTypeSql ? toOneSortExample(entity) : undefined;
        }
      },
      prepareAuthorityAlertName({ application }) {
        // The name of the built-in Authority in its alerts (adminAuthority), the key of its translations in the client.
        application.nodejsAuthorityAlertName = application.authority?.entityAlertName ?? 'authority';
      },
      prepareUserLoginVm({ application }) {
        // The class of the logged user's data: the DTO of the built-in User entity, prepared with the entities, else
        // UserDTO (OAuth2 has no built-in User).
        application.userLoginVmClass = application.user?.dtoClass ?? 'UserDTO';
      },
      prepareMigrations({ application, entities }) {
        if (!application.databaseTypeSql) return;
        // The migrations of the SQL databases, like the Liquibase changelogs of JHipster Spring Boot (see support/migrations.js).
        if (application.generateBuiltInUserEntity) {
          const userPrimaryKeyColumn = primaryKeyColumn(application.user);
          // The TypeScript of its type, in the migration CreateTables.
          application.nodejsUserPrimaryKeyColumn = { ...userPrimaryKeyColumn, type: typescriptColumnType(userPrimaryKeyColumn.type) };
          application.nodejsUserAuthorityJoinTable = userAuthorityJoinTable(application);
        }
        application.nodejsGivenUuidColumns = givenUuidColumns(entities.filter(entity => !entity.skipServer && entity.entityDomainLayer));
        // The migrations of the entities are the ones of their changelogs (the migrations generator).
        for (const entity of entities.filter(entity => !entity.skipServer && entity.entityDomainLayer)) {
          // The join tables of the entity, its @JoinTable the same as its constraints migration.
          const relationships = entity.relationships.filter(relationship => relationship.shouldWriteJoinTable);
          for (const relationship of relationships) {
            relationship.nodejsJoinTable = joinTable(entity, relationship);
          }
          // The relationships whose rows of the join table go with a deleted record, like Hibernate does on the owner side.
          entity.nodejsJoinTableProperties = relationships
            .map(({ relationshipFieldNamePlural }) => `'${relationshipFieldNamePlural}'`)
            .join(', ');
        }
      },
    });
  }

  get [BaseApplicationGenerator.WRITING]() {
    return this.asWritingTaskGroup({
      async cleanup({ application, control }) {
        // The files a former version of the blueprint wrote, removed since: by the blueprintVersion JHipster records.
        if (control.existingProject) {
          await control.cleanupBlueprintFiles({
            '3.0.1': [
              '.server.eslintrc.json',
              '.server.eslintignore',
              'server/src/repository/authority.repository.ts',
              'server/src/repository/user.repository.ts',
              [application.authenticationTypeOauth2, 'node/src/security/password-util.ts'],
            ],
            '4.1.1': [
              // The Dockerfile starts node itself, the database readiness comes from the compose healthchecks.
              'server/scripts/entrypoint.sh',
              [!application.generateUserManagement, 'server/src/web/rest/user.controller.ts', 'server/e2e/user.e2e-spec.ts'],
              [
                !application.generateBuiltInUserEntity,
                'server/src/domain/user.entity.ts',
                'server/src/service/mapper/user.mapper.ts',
                'server/src/service/user.service.ts',
                'server/src/module/user.module.ts',
                'server/src/web/rest/public.user.controller.ts',
              ],
              [
                !application.generateBuiltInAuthorityEntity,
                'server/src/domain/authority.entity.ts',
                'server/src/migrations/1570200490072-SeedUsersRoles.ts',
              ],
            ],
            '4.2.1': [
              // The HTTP helpers of the server moved from src/client (a name taken by the client workspace) to src/common.
              'server/src/client/header-util.ts',
              'server/src/client/request.ts',
              'server/src/client/interceptors/logging.interceptor.ts',
              // The tests run with Vitest (vitest.config.e2e.ts) instead of Jest.
              'server/e2e/jest.e2e.config.json',
              // The webpack bundle (webpack:prod) is removed: the server is built with tsc, like NestJS does by default.
              'server/webpack.server.prod.config.js',
              // The Nest CLI builds and starts the server, and copies the configuration files (assets of nest-cli.json).
              'server/scripts/copy-resources.ts',
              // The development profile of 4.2.0 (BACKEND_ENV=dev) is in .env.dev: the .env file, loaded by every start of the
              // server, would start the built server with the development profile.
              'server/.env',
              // The files of 4.2.0 moved to the feature modules (auth, users, management, common), their specs next to them.
              'server/src/domain/authority.entity.ts',
              'server/src/domain/user.entity.ts',
              'server/src/domain/base/base.entity.ts',
              'server/src/domain/base/pagination.entity.ts',
              'server/src/domain/base/pagination.entity.spec.ts',
              'server/src/module/auth.module.ts',
              'server/src/module/user.module.ts',
              'server/src/security/decorators/auth-user.decorator.ts',
              'server/src/security/decorators/roles.decorator.ts',
              'server/src/security/guards/auth.guard.ts',
              'server/src/security/guards/roles.guard.ts',
              'server/src/security/index.ts',
              'server/src/security/oauth2.authorities.ts',
              'server/src/security/oauth2.config.ts',
              'server/src/security/passport.jwt.strategy.ts',
              'server/src/security/passport.oauth2.strategy.ts',
              'server/src/security/password-util.ts',
              'server/src/security/payload.interface.ts',
              'server/src/security/role-type.ts',
              'server/src/service/auth.service.ts',
              'server/src/service/user.service.ts',
              'server/src/service/dto/base.dto.ts',
              'server/src/service/dto/password-change.dto.ts',
              'server/src/service/dto/user-login.dto.ts',
              'server/src/service/dto/user.dto.ts',
              'server/src/service/mapper/user.mapper.ts',
              'server/src/web/rest/account.controller.ts',
              'server/src/web/rest/management.controller.ts',
              'server/src/web/rest/public.user.controller.ts',
              'server/src/web/rest/user.controller.ts',
              'server/src/web/rest/user.jwt.controller.ts',
              'server/src/web/rest/user.oauth2.controller.ts',
              'server/test/admin/management.controller.spec.ts',
              'server/test/config.spec.ts',
              'server/test/security/oauth2.authorities.spec.ts',
            ],
            '5.0.0-beta.1': [
              // The setup of the tests, named like a test (setup.test.js) though it has none.
              'server/e2e/setup.test.js',
            ],
            '5.0.0-beta.2': [
              // The tests of the guards are together in guards.spec.ts.
              'server/src/auth/guards/auth.guard.spec.ts',
              // The audit fields are the ones of the built-in user only.
              [!application.generateBuiltInUserEntity, 'server/src/common/database/abstract-auditing.entity.ts'],
            ],
          });
        }
      },
      async writingTemplateTask({ application }) {
        await this.writeFiles({
          sections: serverFiles,
          context: application,
        });
      },
      writeSampleKeyStore({ application }) {
        // The keystore of the tls-samples profile, written once like the one of JHipster Spring Boot.
        const keyStoreFile = this.destinationPath(`${SERVER_NODEJS_SRC_DIR}/src/config/tls/keystore-samples.p12`);
        if (this.fs.exists(keyStoreFile)) {
          // A write once file, written back as it is: the KeyStore is told apart from the files no generator writes.
          this.writeDestination(keyStoreFile, this.fs.read(keyStoreFile, { raw: true }), { metadata: { writeOnce: true } });
          this.log.info(`KeyStore '${keyStoreFile}' already exists. Leaving unchanged.`);
        } else {
          // Created with node:crypto, without the keytool of a JDK, like JHipster Spring Boot: with --reproducible-secrets,
          // derived from the creation timestamp, the same application gives the same file.
          const creationTimestamp = this.options.reproducibleSecrets ? this.jhipsterConfig.creationTimestamp : undefined;
          const packageName = application.packageName ?? application.baseName;
          this.writeDestination(keyStoreFile, createKeyStore({ packageName, creationTimestamp }), {
            metadata: { writeOnce: true },
          });
          this.log.info(`KeyStore '${keyStoreFile}' generated successfully.`);
        }
      },
      async writingMailTemplates({ application }) {
        // The mail templates of JHipster Spring Boot (Thymeleaf) converted to the Handlebars templates of the mail module.
        await this.writeFiles({
          rootTemplatesPath: this.fetchFromInstalledJHipster('spring-boot/templates/src/main/resources/templates/mail'),
          blocks: [
            {
              condition: ctx => ctx.generateUserManagement,
              renameTo: (_ctx, file) => `${SERVER_NODEJS_SRC_DIR}/src/templates/mail/${file.replace(/\.html$/, '.hbs')}`,
              transform: [thymeleafMailToHandlebars],
              templates: [
                { sourceFile: 'activationEmail.html', condition: ctx => ctx.generateUserRegistration },
                'creationEmail.html',
                'passwordResetEmail.html',
              ],
            },
          ],
          context: application,
        });
      },
    });
  }

  get [BaseApplicationGenerator.WRITING_ENTITIES]() {
    return this.asWritingEntitiesTaskGroup({
      async cleanup({ control, entities }) {
        if (control.existingProject) {
          await control.cleanupBlueprintFiles({
            '3.0.1': entities.filter(e => !e.skipServer).map(e => `server/src/repository/${e.entityFileName}.repository.ts`),
            // The files of the entities, of 4.2.0, moved to their feature module (src/entities/<entity>).
            '4.2.1': entities
              .filter(entity => !entity.skipServer && !entity.builtIn)
              .flatMap(({ entityFileName, fields }) => [
                `server/src/domain/${entityFileName}.entity.ts`,
                `server/src/module/${entityFileName}.module.ts`,
                `server/src/service/${entityFileName}.service.ts`,
                `server/src/service/dto/${entityFileName}.dto.ts`,
                `server/src/service/mapper/${entityFileName}.mapper.ts`,
                `server/src/web/rest/${entityFileName}.controller.ts`,
                ...fields.filter(field => field.fieldIsEnum).map(field => `server/src/domain/enumeration/${field.enumFileName}.ts`),
              ]),
          });
        }
      },
      async customEntityServerFiles({ application, entities }) {
        for (const entity of entities.filter(entity => !entity.skipServer && entity.entityDomainLayer)) {
          if (application.databaseType === 'mongodb' && entity.relationships.length > 0) {
            throw new Error('relationships not supported in mongodb!');
          }

          await this.writeFiles({
            sections: entityFiles,
            context: { ...application, ...entity },
          });
        }
      },
      async writeCriteriaFiles({ application, entities }) {
        // The criteria shared by the entities whose lists are filtered.
        if (entities.some(entity => !entity.skipServer && entity.nodejsCriteria)) {
          await this.writeFiles({ sections: criteriaFiles, context: application });
        }
      },
      async writeReadOnlyRecordsFiles({ application, entities }) {
        // The records of the read-only entities their end-to-end tests read.
        if (entities.some(entity => !entity.skipServer && entity.entityRestLayer && entity.readOnly)) {
          await this.writeFiles({ sections: readOnlyRecordsFiles, context: application });
        }
      },
    });
  }

  get [BaseApplicationGenerator.WRITING_OBJECTS]() {
    return this.asWritingObjectsTaskGroup({
      async writeEnumFiles({ enums }) {
        // Each enum of the application, written once for the entities of the server using it, its values by their names: a
        // custom value (`LOW (low_level)`) is a label of the client.
        for (const applicationEnum of enums) {
          const references = getEnumReferencesToWrite(applicationEnum, this.options.entities);
          if (!references.some(({ entity }) => !entity.skipServer && entity.entityDomainLayer)) continue;
          const { enumName, enumFileName, enumValues } = applicationEnum;
          await this.writeFile(
            this.fetchFromInstalledJHipster(`client/templates/${TEMPLATES_WEBAPP_SOURCES_DIR}app/entities/enumerations/enum.model.ts.ejs`),
            `${SERVER_NODEJS_SRC_DIR}/src/entities/enumeration/${enumFileName}.ts`,
            { enumName, enumValues: enumValues.map(({ name }) => ({ name, value: name })) },
          );
        }
      },
    });
  }

  get [BaseApplicationGenerator.POST_WRITING]() {
    return this.asPostWritingTaskGroup({
      addConsul({ application, source }) {
        if (!application.serviceDiscoveryConsul) return;
        // The registration in Consul, by the source API of the server: its module, the registration once the server
        // listens, and its properties.
        source.addModuleToAppModule({ moduleClass: 'ConsulModule', modulePath: 'registry/consul.module.ts' });
        source.addMainListeningCode({
          importStatement: "import { ConsulService } from './registry/consul.service.ts';",
          code: [
            '// Registered once it listens, so a gateway routes to the application once it answers.',
            'await app.get(ConsulService).register(listeningPort);',
          ].join('\n'),
        });
        const serviceName = application.baseName.toLowerCase();
        source.addNodeConfig({
          comment: [
            'The registration in Consul, based on the JHipster reference application: enabled with',
            'CLOUD_CONSUL_ENABLED=true, at CLOUD_CONSUL_HOST and CLOUD_CONSUL_PORT.',
          ].join('\n'),
          config: {
            cloud: {
              consul: {
                enabled: false,
                host: 'localhost',
                port: 8500,
                discovery: {
                  'service-name': serviceName,
                  'instance-id': `${serviceName}:\${random.value}`,
                  'health-check-path': '/management/health',
                  'health-check-interval': '10s',
                  'health-check-timeout': '5s',
                  'prefer-ip-address': false,
                },
              },
            },
          },
        });
        for (const profile of ['dev', 'prod']) {
          source.addNodeConfig({ profile, config: { cloud: { consul: { discovery: { 'prefer-ip-address': true } } } } });
        }
      },
      adjustWorkspacePackageJson({ application }) {
        if (application.databaseTypeMongodb) {
          // download the mongod binary at install time, into a directory shared by all workspaces
          this.packageJson.merge({
            allowScripts: {
              'mongodb-memory-server': true,
            },
            config: {
              mongodbMemoryServer: {
                downloadDir: 'node_modules/.cache/mongodb-memory-server',
              },
            },
          });
        } else {
          // better-sqlite3 (dev and test database) downloads or builds its native binding at install time
          this.packageJson.merge({
            allowScripts: {
              'better-sqlite3': true,
            },
          });
        }
      },
      workspacesOverrides({ application }) {
        // npm reads the overrides and the allowScripts of the root package.json only: the ones of the server and the client
        // workspaces (like the overrides of the Vue client) are merged into it, like the workspaces generator of JHipster
        // does. By their folders: JHipster adds the client to the workspaces of the root in its own post writing.
        for (const folder of [application.nodeServerRootDir, application.clientFrameworkAny && application.clientRootDir]) {
          if (folder) {
            this.packageJson.merge(rootPackageJsonOfWorkspace(this.readDestinationJSON(`${folder}package.json`)));
          }
        }
      },
      ignoreClientIssues({ application }) {
        if (application.clientFrameworkNo) return;
        // TODO use source.addEslintConfig
        this.editFile(
          `${application.clientRootDir}/eslint.config.ts`,
          createNeedleCallback({
            needle: 'eslint-add-config',
            contentToAdd: String.raw`{
  files: ["${this.relativeDir(application.clientRootDir, application.clientSrcDir)}**/*"],
  rules: { "@typescript-eslint/no-unsafe-return": "off" },
},`,
          }),
        );
      },
    });
  }

  get [BaseApplicationGenerator.POST_WRITING_ENTITIES]() {
    return this.asPostWritingEntitiesTaskGroup({
      async postWritingEntitiesTemplateTask({ entities, source }) {
        for (const entity of entities.filter(entity => !entity.skipServer)) {
          const { nodejsModulePath, entityClass } = entity;
          if (entity.entityDomainLayer) {
            source.addModuleToAppModule({ moduleClass: `${entityClass}Module`, modulePath: nodejsModulePath });
          }
        }
      },
    });
  }
}
