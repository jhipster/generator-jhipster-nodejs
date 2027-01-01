import { SERVER_NODEJS_SRC_DIR } from '../generator-nodejs-constants.js';

const SERVER_NODEJS_DIR = `${SERVER_NODEJS_SRC_DIR}/`;

export const serverFiles = {
  common: [
    {
      templates: ['README.md.jhi.nodejs', '.gitignore.jhi.nodejs'],
    },
    {
      path: SERVER_NODEJS_DIR,
      // The users administration API, not generated with OAuth2 (users come from the identity provider).
      condition: ctx => ctx.generateUserManagement,
      templates: ['src/users/user.controller.ts', 'src/users/login-path.pipe.ts', 'e2e/user.e2e-spec.ts', 'src/auth/auth.service.spec.ts'],
    },
    {
      path: SERVER_NODEJS_DIR,
      // The mail module: the account mails of the user management, or the mails of a blueprint (nodejsMail).
      condition: ctx => ctx.nodejsMail,
      templates: [
        'src/mail/mail.service.ts',
        'src/mail/mail.module.ts',
        'src/mail/mail.module.spec.ts',
        'src/mail/mail.service.spec.ts',
        'src/mail/mail-settings.provider.ts',
        'src/mail/mail-settings.provider.spec.ts',
      ],
    },

    {
      path: SERVER_NODEJS_DIR,
      // The users of the application, of its user management (none with OAuth2).
      condition: ctx => ctx.generateBuiltInUserEntity,
      templates: [
        'src/users/user.entity.ts',
        'src/common/database/abstract-auditing.entity.ts',
        'src/users/user.mapper.ts',
        'src/users/user.mapper.spec.ts',
        'src/users/user.service.ts',
        'src/users/user.module.ts',
        'src/users/public.user.controller.ts',
      ],
    },
    {
      path: SERVER_NODEJS_DIR,
      // The audit dates of the users, which TypeORM gives itself on MongoDB.
      condition: ctx => ctx.generateBuiltInUserEntity && ctx.databaseTypeSql,
      templates: ['src/common/database/auditing.subscriber.ts', 'src/common/database/auditing.subscriber.spec.ts'],
    },
    {
      path: SERVER_NODEJS_DIR,
      // The transformers of the columns whose values the SQL drivers do not give as the API exchanges them.
      condition: ctx => ctx.databaseTypeSql,
      templates: ['src/common/database/column-transformers.ts', 'src/common/database/column-transformers.spec.ts'],
    },
    {
      path: SERVER_NODEJS_DIR,
      // The connections of SQLite, the database of the dev and the test profiles at least.
      condition: ctx => ctx.databaseTypeSql,
      templates: ['src/common/database/sqlite.ts', 'src/common/database/sqlite.spec.ts'],
    },
    {
      path: SERVER_NODEJS_DIR,
      // The tables of the built-in users (SQL), the schema synchronized from the entities (MongoDB, its indices).
      condition: ctx => ctx.databaseTypeMongodb || ctx.generateBuiltInUserEntity || ctx.generateBuiltInAuthorityEntity,
      templates: ['src/migrations/1570200270081-CreateTables.ts'],
    },
    {
      path: SERVER_NODEJS_DIR,
      // The transactions of SQLite, the database of the dev and the test profiles at least.
      condition: ctx => ctx.databaseTypeSql,
      templates: ['src/common/database/lost-transaction.subscriber.ts', 'src/common/database/lost-transaction.subscriber.spec.ts'],
    },
    {
      path: SERVER_NODEJS_DIR,
      // The connections of Oracle: the instants with their time zone, the dates in the format of the requests, the names of the tables.
      condition: ctx => ctx.prodDatabaseTypeOracle,
      templates: ['src/common/database/oracle.ts', 'src/common/database/oracle.spec.ts'],
    },
    {
      path: SERVER_NODEJS_DIR,
      // The connections of SQL Server: the instants in UTC, the dates and the times as they are.
      condition: ctx => ctx.prodDatabaseTypeMssql,
      templates: ['src/common/database/mssql.ts', 'src/common/database/mssql.spec.ts'],
    },
    {
      path: SERVER_NODEJS_DIR,
      condition: ctx => ctx.databaseTypeSql,
      // The column types of the database of the active profiles, given to the entities and to the migrations.
      templates: [
        'src/migrations/support/schema.ts',
        'src/migrations/support/schema.spec.ts',
        'src/migrations/support/schema.databases.spec.ts',
        'src/migrations/support/json-migration.ts',
        'src/migrations/support/json-migration.spec.ts',
        'src/migrations/support/json-migration.changes.spec.ts',
        'src/migrations/support/json-migration.schema.json',
        'src/migrations/support/contexts.ts',
        'src/migrations/support/contexts.spec.ts',
        'src/common/database/column-types.ts',
        'src/common/database/column-types.spec.ts',
      ],
    },
    {
      path: SERVER_NODEJS_DIR,
      condition: ctx => ctx.nodejsGivenUuidColumns?.length > 0,
      templates: [
        'src/migrations/1570200490073-LowerCaseUuids.ts',
        'src/migrations/support/uuids.ts',
        'src/migrations/support/uuids.spec.ts',
      ],
    },
    {
      path: SERVER_NODEJS_DIR,
      condition: ctx => ctx.generateBuiltInAuthorityEntity,
      templates: [
        'src/users/authority.entity.ts',
        'src/migrations/1570200490072-SeedUsersRoles.ts',
        'src/users/dto/authority.dto.ts',
        'src/users/authority.controller.ts',
        'src/users/authority.module.ts',
        'e2e/authority.e2e-spec.ts',
      ],
    },
    {
      path: SERVER_NODEJS_DIR,
      condition: ctx => ctx.generateBuiltInAuthorityEntity && ctx.initialUsers.some(({ profiles }) => profiles),
      templates: ['src/migrations/support/initial-users.ts', 'src/migrations/support/initial-users.spec.ts'],
    },
    {
      path: SERVER_NODEJS_DIR,
      templates: [
        'src/users/dto/user.dto.ts',
        'src/management/management.controller.ts',
        'src/management/health.controller.ts',
        'src/management/health.module.ts',
        'src/management/management.module.ts',
        'src/management/loggers.controller.ts',
        'src/management/metrics.controller.ts',
        'src/management/configuration.controller.ts',
        'src/management/configuration.controller.spec.ts',
        'src/management/api-docs.controller.ts',
        'src/management/api-docs.service.ts',
        'src/common/metrics.ts',
        'src/common/metrics.spec.ts',
        'src/common/logging.ts',
        'src/common/logging.spec.ts',
        'src/auth/decorators/auth-user.decorator.ts',
        'src/auth/decorators/auth-user.decorator.spec.ts',
        'src/auth/auth.module.ts',
        'src/config/application-dev.yml',
        'src/config/application-test.yml',
        'src/config.ts',
        'src/config/application-prod.yml',
        'src/config/application-secret-samples.yml',
        'src/config/application-tls.yml',
        'src/config/application-tls-samples.yml',
        'src/config/application.yml',
        'src/common/database/pagination.entity.ts',
        'src/common/database/pageable.ts',
        'src/common/database/pageable.spec.ts',
        'src/common/database/pagination.entity.spec.ts',
        'src/auth/guards/roles.guard.ts',
        'src/auth/guards/auth.guard.ts',
        'src/auth/guards/guards.spec.ts',
        'src/auth/path-rules.ts',
        'src/auth/path-rules.spec.ts',
        'src/auth/path-rules.middleware.ts',
        'src/auth/path-rules.middleware.spec.ts',
        'src/auth/request-authenticator.ts',
        'src/auth/role-type.ts',
        'src/auth/decorators/public.decorator.ts',
        'src/auth/decorators/roles.decorator.ts',
        'src/auth/index.ts',
        'src/common/header-util.ts',
        'src/common/header-util.spec.ts',
        'src/common/interceptors/logging.interceptor.ts',
        'src/common/interceptors/response-headers.interceptor.ts',
        'src/common/interceptors/response-headers.interceptor.spec.ts',
        'src/common/request.ts',
        'src/common/errors/error-constants.ts',
        'src/common/errors/problem.exception.ts',
        'src/common/errors/body-validation.pipe.ts',
        'src/common/errors/json-body.interceptor.ts',
        'src/common/errors/json-body.interceptor.spec.ts',
        'src/common/errors/acceptable-response.interceptor.ts',
        'src/common/errors/acceptable-response.interceptor.spec.ts',
        'src/common/errors/problem.exception.spec.ts',
        'src/common/errors/body-validation.pipe.spec.ts',
        'src/common/errors/problem-details.filter.ts',
        'src/common/errors/problem-details.filter.spec.ts',
        'src/common/errors/route-methods.ts',
        'src/common/errors/route-methods.spec.ts',
        'src/common/errors/data-integrity.ts',
        'src/common/errors/data-integrity.spec.ts',
        'src/common/reference-by-id.spec.ts',
        'src/common/parse-id.pipe.spec.ts',
        'src/common/reference-by-id.ts',
        'src/common/parse-id.pipe.ts',
        'src/common/uuid.ts',
        'src/common/uuid.spec.ts',
        'src/auth/auth.service.ts',
        'src/common/dto/dto-support.ts',
        'src/common/dto/dto-support.spec.ts',
        'src/common/dto/dto-validators.spec.ts',
        'src/main.ts',
        'src/main.spec.ts',
        'src/app.config.ts',
        'src/application-config.ts',
        'src/common/common.module.ts',
        'src/swagger.ts',
        'src/tls.ts',
        'src/tls.spec.ts',
        'src/app.module.ts',
        'src/orm.config.ts',
        'src/orm.config.spec.ts',
        // The migrations of the developer, written once.
        { file: 'src/custom-migrations.ts', override: false },
        'tsconfig.build.json',
        'src/management/management.controller.spec.ts',
        'src/management/health.controller.spec.ts',
        'src/common/interceptors/logging.interceptor.spec.ts',
        'src/config.spec.ts',
        'src/app.config.spec.ts',
        'nest-cli.json',
        {
          // The profile of the development scripts (nest start --env-file .env.dev), not of the built application.
          file: 'env',
          renameTo: () => '.env.dev',
        },
        'eslint.config.mjs',
        'package.json',
        'tsconfig.json',
        'vitest.config.ts',
        'vitest.config.e2e.ts',
        'vitest.config.coverage.ts',
        'README.md',
        'sonar-project.properties',
        'ormconfig.ts',
      ],
    },
    {
      path: SERVER_NODEJS_DIR,
      // The migrations of the developers, created after the constraints migrations of the entities (SQL).
      condition: ctx => ctx.databaseTypeSql,
      templates: ['typeorm-migration.ts'],
    },
    {
      path: SERVER_NODEJS_DIR,
      condition: ctx => ctx.serviceDiscoveryEureka,
      templates: ['src/registry/eureka.service.ts', 'src/registry/eureka.service.spec.ts'],
    },
    {
      path: SERVER_NODEJS_DIR,
      condition: ctx => ctx.serviceDiscoveryConsul,
      templates: ['src/registry/consul.module.ts', 'src/registry/consul.service.ts', 'src/registry/consul.service.spec.ts'],
    },
    {
      path: SERVER_NODEJS_DIR,
      // Validates the sort of the entity lists by introspection of the TypeORM metadata.
      templates: ['src/common/sortable-properties.ts', 'src/common/sortable-properties.spec.ts'],
    },
  ],
  account: [
    {
      path: SERVER_NODEJS_DIR,
      // The account API, but in a microservice, which only validates the tokens, like JHipster Spring Boot.
      condition: ctx => ctx.generateAuthenticationApi,
      templates: ['src/auth/account.controller.ts'],
    },
    {
      path: SERVER_NODEJS_DIR,
      // The names the account of MongoDB always has.
      condition: ctx => ctx.generateUserManagement && ctx.databaseTypeMongodb,
      templates: ['src/auth/account.controller.spec.ts'],
    },
  ],
  e2e: [
    {
      path: SERVER_NODEJS_DIR,
      templates: [
        'e2e/app.e2e-spec.ts',
        'e2e/cors.e2e-spec.ts',
        'e2e/forwarded-headers.e2e-spec.ts',
        'e2e/management.e2e-spec.ts',
        'e2e/path-rules.e2e-spec.ts',
        'e2e/setup.js',
      ],
    },
    {
      path: SERVER_NODEJS_DIR,
      condition: generator => generator.generateUserManagement,
      templates: ['e2e/account.e2e-spec.ts'],
    },
    {
      path: SERVER_NODEJS_DIR,
      condition: generator => generator.generateUserRegistration,
      templates: [
        'src/auth/registration.service.ts',
        'src/auth/registration.service.spec.ts',
        'src/auth/registration.controller.ts',
        'e2e/registration.e2e-spec.ts',
      ],
    },
  ],
  other: [
    {
      templates: ['package.json'],
    },
  ],
  rateLimit: [
    {
      path: SERVER_NODEJS_DIR,
      condition: ctx => ctx.nodejsRateLimit,
      templates: ['src/auth/rate-limit.ts', 'e2e/rate-limit.e2e-spec.ts'],
    },
  ],
  bearer: [
    {
      path: SERVER_NODEJS_DIR,
      condition: ctx => !ctx.authenticationTypeSession,
      templates: ['src/auth/bearer-challenge.ts', 'src/auth/bearer-challenge.spec.ts', 'src/auth/request-authenticator.spec.ts'],
    },
  ],
  jwt: [
    {
      path: SERVER_NODEJS_DIR,
      condition: ctx => ctx.authenticationTypeJwt,
      templates: [
        'src/auth/passport.jwt.strategy.ts',
        'src/auth/passport.jwt.strategy.spec.ts',
        'src/auth/payload.interface.ts',
        'src/auth/jwt.config.ts',
        'src/auth/jwt.config.spec.ts',
      ],
    },
    {
      path: SERVER_NODEJS_DIR,
      // The authentication API, without built-in User (a microservice) the application only validates the tokens.
      condition: ctx => ctx.authenticationTypeJwt && ctx.generateBuiltInUserEntity,
      templates: ['src/auth/user.jwt.controller.ts', 'src/auth/user.jwt.controller.spec.ts', 'src/auth/dto/user-login.dto.ts'],
    },
    {
      path: SERVER_NODEJS_DIR,
      condition: ctx => ctx.authenticationTypeJwt && ctx.generateUserManagement,
      templates: ['e2e/jwt.e2e-spec.ts'],
    },
  ],
  userManagement: [
    {
      path: SERVER_NODEJS_DIR,
      // The passwords of the users of the user management, the ones of JWT and of the sessions.
      condition: ctx => ctx.generateUserManagement,
      templates: [
        'src/auth/password-util.ts',
        'src/auth/password.service.ts',
        'src/auth/dto/password-change.dto.ts',
        'src/auth/dto/key-and-password.dto.ts',
      ],
    },
  ],
  session: [
    {
      path: SERVER_NODEJS_DIR,
      // The sessions of the server, of the session login and of the OAuth2 login, protected from CSRF.
      condition: ctx => ctx.authenticationUsesCsrf && ctx.generateAuthenticationApi,
      templates: [
        'src/auth/csrf.middleware.ts',
        'src/auth/csrf.middleware.spec.ts',
        'src/auth/session.entity.ts',
        'src/auth/session.middleware.ts',
        'src/auth/session.store.ts',
        'src/auth/session.store.spec.ts',
      ],
    },
    {
      path: SERVER_NODEJS_DIR,
      condition: ctx => ctx.authenticationUsesCsrf && ctx.generateAuthenticationApi && ctx.databaseTypeSql,
      templates: ['src/migrations/1570200270082-CreateSessions.ts'],
    },
    {
      path: SERVER_NODEJS_DIR,
      condition: ctx => ctx.authenticationTypeSession,
      templates: [
        'src/auth/user.session.controller.ts',
        'src/auth/user.session.controller.spec.ts',
        'src/auth/session-user.middleware.ts',
        'src/auth/session-user.middleware.spec.ts',
        'src/auth/persistent-token.entity.ts',
        'src/auth/remember-me.service.ts',
        'src/auth/remember-me.service.spec.ts',
        'e2e/session.e2e-spec.ts',
        'e2e/csrf-request.ts',
      ],
    },
    {
      path: SERVER_NODEJS_DIR,
      condition: ctx => ctx.authenticationTypeSession && ctx.databaseTypeSql,
      templates: ['src/migrations/1570200270083-CreatePersistentTokens.ts'],
    },
  ],
  oauth2: [
    {
      path: SERVER_NODEJS_DIR,
      condition: generator => generator.authenticationTypeOauth2,
      templates: [
        'src/auth/oauth2.config.ts',
        'src/auth/oauth2.config.spec.ts',
        'src/auth/oauth2.authorities.ts',
        'src/auth/passport.oauth2-bearer.strategy.ts',
        'src/auth/oauth2.authorities.spec.ts',
        'e2e/oauth2-bearer.e2e-spec.ts',
      ],
    },
    {
      path: SERVER_NODEJS_DIR,
      // The login with the identity provider, in a session.
      condition: generator => generator.authenticationTypeOauth2 && generator.authenticationUsesCsrf && generator.generateAuthenticationApi,
      templates: [
        'src/auth/user.oauth2.controller.ts',
        'src/auth/user.oauth2.controller.spec.ts',
        'src/auth/passport.oauth2.strategy.ts',
        'src/auth/guards/oauth2-login.guard.ts',
        'src/auth/passport.oauth2.strategy.spec.ts',
        'e2e/oauth2-login.e2e-spec.ts',
      ],
    },
  ],
};

/** The criteria of the lists of the entities with filter, like the QueryService of JHipster Spring Boot. */
export const criteriaFiles = {
  criteria: [
    {
      path: SERVER_NODEJS_DIR,
      templates: [
        'src/common/database/criteria.ts',
        'src/common/database/criteria.spec.ts',
        'src/common/database/criteria.metadata.spec.ts',
      ],
    },
  ],
};

/** The records of the read-only entities the end-to-end tests store, which their REST API does not write. */
export const readOnlyRecordsFiles = {
  readOnlyRecords: [
    {
      path: SERVER_NODEJS_DIR,
      templates: ['e2e/read-only-records.ts'],
    },
  ],
};
