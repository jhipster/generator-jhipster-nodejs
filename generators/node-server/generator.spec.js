import { beforeAll, describe, expect, it } from 'expect-node';
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

import { defaultHelpers as helpers, result } from 'generator-jhipster/testing';

import { compareModulePaths } from './support/index.js';

const SUB_GENERATOR = 'node-server';
const SUB_GENERATOR_NAMESPACE = `jhipster-nodejs:${SUB_GENERATOR}`;

/** The warnings of the last generation. */
const warnings = () => result.env.adapter.log.warn.mock.calls.map(call => call.arguments.join(' '));

describe('SubGenerator node-server of nodejs JHipster blueprint', () => {
  describe('run', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig()
        .withOptions({
          ignoreNeedlesError: true,
        })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .withBlueprintConfig({});
    });

    it('should match the files snapshot', () => {
      expect(result.getStateSnapshot()).toMatchSnapshot();
    });

    it('should register the configuration in the ConfigModule of @nestjs/config', () => {
      result.assertFileContent(
        'server/src/app.module.ts',
        'ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, cache: true, load: [configuration] })',
      );
      result.assertJsonFileContent('server/package.json', { dependencies: { '@nestjs/config': /./ } });
    });

    it('should check the server and the client sources with prettier', () => {
      result.assertJsonFileContent('package.json', { scripts: { 'prettier:check': /server\/src\/\*\*\/.*client\// } });
    });

    it('should declare express, which the server imports: pnpm exposes no package a dependency brings', () => {
      result.assertJsonFileContent('server/package.json', { dependencies: { express: /./, '@nestjs/platform-express': /./ } });
    });

    it('should import the TypeScript files', () => {
      result.assertFileContent('server/tsconfig.json', '"rewriteRelativeImportExtensions": true');
      result.assertFileContent('server/src/main.ts', "import { AppModule } from './app.module.ts';");
    });

    it('should generate the server as ES modules', () => {
      result.assertJsonFileContent('server/package.json', {
        type: 'module',
        // Node.js runs the TypeScript scripts as they are (type stripping)
        scripts: { typeorm: /typeorm -d ormconfig\.ts$/ },
      });
      const { devDependencies } = result.fs.readJSON(join(result.cwd, 'server/package.json'));
      expect(devDependencies).not.toHaveProperty('ts-node');
      result.assertFileContent('server/tsconfig.json', '"ormconfig.ts"');
    });

    it('should build and start the server with the Nest CLI', () => {
      expect(result.fs.readJSON(join(result.cwd, 'server/package.json'))).toMatchObject({
        // The development scripts run with the profile of .env.dev, the built application with the BACKEND_ENV of its environment.
        scripts: { build: 'nest build', 'start:dev': 'nest start --watch --env-file .env.dev', 'start:prod': 'node dist/main.js' },
        devDependencies: { '@nestjs/cli': expect.any(String) },
      });
      // The Nest CLI copies the configuration files next to the build.
      result.assertJsonFileContent('server/nest-cli.json', {
        compilerOptions: { assets: [{ include: 'config/**/*', outDir: 'dist' }], watchAssets: true },
      });
      result.assertNoFile('server/scripts/copy-resources.ts');
      result.assertFileContent('server/.env.dev', 'BACKEND_ENV=dev');
      result.assertNoFile('server/.env');
      result.assertFileContent('.gitignore', /^server\/\.env$/m);
      result.assertFileContent('server/src/main.ts', "import { AppModule } from './app.module.ts';");
    });

    it('should test the server with Vitest', () => {
      result.assertJsonFileContent('server/package.json', {
        scripts: {
          test: 'vitest run',
          'test:cov': 'vitest run --config ./vitest.config.coverage.ts --coverage --silent',
          'test:e2e': 'vitest run --config ./vitest.config.e2e.ts --silent',
        },
        devDependencies: { vitest: /./, vite: /./, '@vitest/coverage-v8': /./ },
      });
      const { dependencies, devDependencies } = result.fs.readJSON(join(result.cwd, 'server/package.json'));
      expect(Object.keys({ ...dependencies, ...devDependencies }).filter(name => name.includes('jest'))).toEqual([]);
      result.assertFile(['server/vitest.config.ts', 'server/vitest.config.e2e.ts']);
      // The unit and the end-to-end tests together cover the whole server.
      result.assertFileContent('server/vitest.config.coverage.ts', 'thresholds: { 100: true }');
      result.assertJsonFileContent('package.json', { scripts: { 'test:server:coverage': 'npm run test:cov -w server' } });
      result.assertNoFile('server/e2e/jest.e2e.config.json');
    });

    it('root scripts should run the server and the client workspaces', () => {
      result.assertJsonFileContent('package.json', {
        scripts: {
          build: 'npm run build -w server && npm run build -w client',
          lint: 'npm run lint --workspaces',
          'lint:fix': 'npm run lint:fix --workspaces',
          test: 'npm test --workspaces',
        },
      });
    });

    it('root package.json should provide the tools and the server scripts the client scripts use', () => {
      expect(result.fs.readJSON(join(result.cwd, 'package.json'))).toMatchObject({
        config: { backend_port: 8080 },
        devDependencies: { concurrently: expect.any(String), 'wait-on': expect.any(String) },
        scripts: {
          'backend:start': 'npm run start:server',
          'ci:e2e:package': 'npm run build',
          'ci:e2e:server:start': 'BACKEND_ENV=test npm run start:prod -w server',
          'ci:server:await': expect.stringContaining(
            'wait-on -t 180000 http-get://127.0.0.1:$npm_package_config_backend_port/management/health ',
          ),
        },
      });
    });

    it('should build the server with tsc, without a webpack bundle', () => {
      const { scripts, devDependencies } = result.fs.readJSON(join(result.cwd, 'server/package.json'));
      expect(Object.entries({ ...scripts, ...devDependencies }).filter(entry => entry.join(' ').includes('webpack'))).toEqual([]);
      result.assertNoFile('server/webpack.server.prod.config.js');
    });

    it('should convert the mail templates of JHipster Spring Boot to Handlebars', () => {
      result.assertFileContent(
        'server/src/templates/mail/activationEmail.hbs',
        "<p>{{message 'email.activation.greeting' user.login}}</p>",
      );
      result.assertFileContent(
        'server/src/templates/mail/creationEmail.hbs',
        '<a href="{{baseUrl}}/account/reset/finish?key={{user.resetKey}}">{{baseUrl}}/account/reset/finish?key={{user.resetKey}}</a>',
      );
      result.assertFileContent('server/src/templates/mail/passwordResetEmail.hbs', "<title>{{message 'email.reset.title'}}</title>");
      for (const template of ['activationEmail', 'creationEmail', 'passwordResetEmail']) {
        result.assertNoFileContent(`server/src/templates/mail/${template}.hbs`, 'th:');
      }
    });

    it('should create the JWT secret', () => {
      const { jwtSecretKey } = result.fs.readJSON(join(result.cwd, '.yo-rc.json'))['generator-jhipster'];
      expect(jwtSecretKey).toBeTruthy();
      result.assertFileContent('server/src/config/application-secret-samples.yml', `base64-secret: ${jwtSecretKey}`);
      result.assertNoFileContent('server/src/config/application.yml', 'base64-secret:');
    });

    it('should write the profiles of JHipster Spring Boot', () => {
      result.assertFile([
        'server/src/config/application-secret-samples.yml',
        'server/src/config/application-tls.yml',
        'server/src/config/application-tls-samples.yml',
        'server/src/config/tls/keystore-samples.p12',
      ]);
      result.assertFileContent('server/src/main.ts', "if (isProfileActive('api-docs')) {");
    });

    it('should keep the credentials of the prod database in the secret-samples profile', () => {
      result.assertFileContent('server/src/config/application-prod.yml', "  username: ''\n  password: ''\n");
      result.assertFileContent('server/src/config/application-secret-samples.yml', /^database:\n {2}username: \S+/m);
    });
  });
  describe('with reproducible secrets', () => {
    // The JWT secret and the keystore of a generation, with or without --reproducible-secrets.
    const generate = async options => {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true, creationTimestamp: 1700000000000 })
        .withOptions({ ignoreNeedlesError: true, ...options })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .withBlueprintConfig({});
      return {
        jwtSecretKey: result.fs.readJSON(join(result.cwd, '.yo-rc.json'))['generator-jhipster'].jwtSecretKey,
        keyStore: result.fs.read(join(result.cwd, 'server/src/config/tls/keystore-samples.p12'), { raw: true }),
      };
    };

    it('should derive the JWT secret and the keystore from the creation timestamp, like JHipster Spring Boot', async () => {
      const first = await generate({ reproducibleSecrets: true });
      const second = await generate({ reproducibleSecrets: true });
      const random = await generate({});

      expect(second.jwtSecretKey).toBe(first.jwtSecretKey);
      expect(second.keyStore.equals(first.keyStore)).toBe(true);
      expect(random.jwtSecretKey).not.toBe(first.jwtSecretKey);
      expect(random.keyStore.equals(first.keyStore)).toBe(false);
    });
  });
  describe('with translations', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true, enableTranslation: true })
        .withOptions({
          ignoreNeedlesError: true,
        })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .withBlueprintConfig({});
    });

    it('alert headers should be translation keys', () => {
      result.assertFileContent('server/src/common/header-util.ts', '`${this.applicationName}.${entityName}.${action}`');
      result.assertNoFileContent('server/src/common/header-util.ts', 'with identifier');
    });
  });

  describe('without translations', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true, enableTranslation: false })
        .withOptions({
          ignoreNeedlesError: true,
        })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .withBlueprintConfig({});
    });

    it('alert headers should be messages, without the translation keys', () => {
      result.assertFileContent('server/src/common/header-util.ts', 'created: `A new ${entityName} is created`');
      result.assertFileContent('server/src/common/header-util.ts', '`${subject} with identifier ${param}`');
      result.assertNoFileContent('server/src/common/header-util.ts', '.${action}`');
      result.assertNoFileContent('server/src/common/header-util.ts', 'enableTranslation');
    });
  });

  describe('with skipUserRegistration', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true, skipUserRegistration: true })
        .withOptions({
          ignoreNeedlesError: true,
        })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .withBlueprintConfig({});
    });

    it('should not write the registration nor the activation of an account, like JHipster Spring Boot', () => {
      result.assertNoFile([
        'server/src/auth/registration.service.ts',
        'server/src/auth/registration.controller.ts',
        'server/e2e/registration.e2e-spec.ts',
      ]);
      result.assertNoFileContent('server/src/auth/auth.module.ts', 'Registration');
      result.assertNoFileContent('server/src/mail/mail.service.ts', 'sendActivationEmail');
      result.assertNoFile('server/src/templates/mail/activationEmail.hbs');
    });

    it('should not remove the users not activated, with no scheduled task', () => {
      result.assertNoFileContent('server/src/app.module.ts', 'ScheduleModule');
      const { dependencies } = result.fs.readJSON(join(result.cwd, 'server/package.json'));
      expect(dependencies).not.toHaveProperty('@nestjs/schedule');
    });

    it('should keep the other mails and pages of an account', () => {
      result.assertFile(['server/src/templates/mail/creationEmail.hbs', 'server/src/templates/mail/passwordResetEmail.hbs']);
      result.assertFileContent('server/src/auth/account.controller.ts', "@Post('/account/reset-password/init')");
    });
  });

  describe('without client', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({
          skipClient: true,
        })
        .withOptions({
          ignoreNeedlesError: true,
        })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .withBlueprintConfig({});
    });

    it('should match the files snapshot', () => {
      expect(result.getStateSnapshot()).toMatchSnapshot();
    });

    it('README should match snapshot', () => {
      expect(result.getSnapshot('**/README.md')).toMatchSnapshot();
    });

    it('root scripts should run the server workspace', () => {
      result.assertJsonFileContent('package.json', {
        scripts: {
          build: 'npm run build -w server',
          lint: 'npm run lint --workspaces',
          'lint:fix': 'npm run lint:fix --workspaces',
          start: 'npm run start:server',
          test: 'npm test --workspaces',
          // The watch scripts of JHipster run the server alone without a client.
          'backend:start': 'npm run start:server',
          watch: 'concurrently npm:backend:start',
        },
      });
      expect(result.fs.readJSON(join(result.cwd, 'package.json')).devDependencies).toHaveProperty('concurrently');
      result.assertNoFileContent('package.json', 'no client');
    });
  });
  describe('in a monorepository', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true })
        .withOptions({
          ignoreNeedlesError: true,
          monorepository: true,
        })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .withBlueprintConfig({});
    });

    it('should leave the prettier scripts to the root of the monorepository', () => {
      const { scripts } = result.fs.readJSON(join(result.cwd, 'package.json'));
      expect(scripts).not.toHaveProperty('prettier:check');
      expect(scripts).not.toHaveProperty('prettier:format');
    });
  });

  describe('with skipDocker, set by a blueprint composing this one', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ authenticationType: 'oauth2' })
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .withBlueprintConfig({ skipDocker: true });
    });

    it('should write no Docker file nor script', () => {
      result.assertNoFile(['Dockerfile', '.dockerignore', 'docker/app.yml', 'docker/keycloak.yml', 'docker/sonar.yml']);
      const { scripts } = result.fs.readJSON(join(result.cwd, 'package.json'));
      expect(Object.keys(scripts).filter(script => script.includes('docker') || script === 'services:up' || script === 'app:up')).toEqual(
        [],
      );
    });

    it('should tell no Docker in the READMEs nor in the configuration files', () => {
      result.assertNoFileContent('README.md', 'docker compose');
      result.assertNoFileContent('README.md', 'Docker configurations for the application');
      for (const file of ['server/README.md', 'server/src/config/application-dev.yml', 'server/src/config/application-prod.yml']) {
        result.assertNoFileContent(file, /docker/i);
      }
    });
  });

  describe('with mariadb', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({
          prodDatabaseType: 'mariadb',
          skipClient: true,
        })
        .withOptions({
          ignoreNeedlesError: true,
        })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .withBlueprintConfig({});
    });

    it('should use the MySQL driver', () => {
      result.assertFileContent('server/src/config/application-prod.yml', 'type: mariadb');
      result.assertFileContent('server/src/orm.config.ts', /'?mariadb'?: \(\) => require\('mysql2'\)/);
      result.assertJsonFileContent('server/package.json', { dependencies: { mysql2: /./ } });
    });
  });

  describe('with sqlite as the prod database', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ prodDatabaseType: 'sqlite', skipClient: true })
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .withBlueprintConfig({});
    });

    it('should open a SQLite file, without a database server', () => {
      result.assertFileContent('server/src/config/application-prod.yml', /type: better-sqlite3\n.*\n {2}name: 'jhipster\.sqlite'/);
      // The database section, up to the next one: no host, port, username or password.
      const database = /^database:\n(?: {2}.*\n|\n)*/m.exec(result.fs.read(join(result.cwd, 'server/src/config/application-prod.yml')))[0];
      expect(database).not.toMatch(/^ {2}(host|port|username|password):/m);
      result.assertNoFileContent('server/src/config/application-secret-samples.yml', /^database:/m);
    });

    it('should declare better-sqlite3 as a dependency of the server, once', () => {
      const { dependencies, devDependencies } = result.fs.readJSON(join(result.cwd, 'server/package.json'));
      expect(dependencies).toHaveProperty('better-sqlite3');
      expect(devDependencies).not.toHaveProperty('better-sqlite3');
      result.assertFileContent('server/src/orm.config.ts', "'better-sqlite3': () => require('better-sqlite3')");
    });

    it('should build the native module of SQLite and keep the database in a folder of the node user in the image', () => {
      result.assertFileContent('Dockerfile', 'npm rebuild better-sqlite3');
      result.assertFileContent('Dockerfile', 'ENV DATABASE_NAME=/usr/src/app/data/jhipster.sqlite');
    });

    it('should not write the docker:db scripts of a database service', () => {
      const { scripts } = result.fs.readJSON(join(result.cwd, 'package.json'));
      expect(scripts['docker:db:up']).toMatch(/^echo /);
      expect(scripts).not.toHaveProperty('docker:db:down');
    });
  });

  for (const [devDatabaseType, sqliteDevDatabaseType, database] of [
    ['h2Disk', 'sqlite', '../tmp/db/sqlite-dev-db.sql'],
    ['h2Memory', 'sqliteMemory', ':memory:'],
  ]) {
    describe(`with devDatabaseType ${devDatabaseType}`, () => {
      beforeAll(async function () {
        await helpers
          .run(SUB_GENERATOR_NAMESPACE)
          .withJHipsterConfig({ devDatabaseType, skipClient: true })
          .withOptions({ ignoreNeedlesError: true })
          .withJHipsterGenerators()
          .withConfiguredBlueprint()
          .withBlueprintConfig({});
      });

      it(`should migrate it to ${sqliteDevDatabaseType}`, () => {
        result.assertJsonFileContent('.yo-rc.json', { 'generator-jhipster': { devDatabaseType: sqliteDevDatabaseType } });
        result.assertFileContent('server/src/config/application-dev.yml', `name: '${database}'`);
      });
    });
  }

  for (const [config, refused] of [
    [{ searchEngine: 'elasticsearch' }, 'searchEngine elasticsearch'],
    [{ cacheProvider: 'redis' }, 'cacheProvider redis'],
    [{ websocket: 'spring-websocket' }, 'websocket spring-websocket'],
    [{ messageBroker: 'kafka' }, 'messageBroker kafka'],
    [{ authenticationType: 'session', applicationType: 'microservice' }, 'authenticationType session of a microservice'],
    [{ authenticationType: 'session', skipUserManagement: true }, 'authenticationType session with skipUserManagement'],
    [{ reactive: true }, 'reactive'],
  ]) {
    describe(`with ${refused}`, () => {
      it('should fail with an unsupported option error', async () => {
        await expect(
          helpers
            .run(SUB_GENERATOR_NAMESPACE)
            .withJHipsterConfig({ ...config, skipClient: true })
            .withOptions({ ignoreNeedlesError: true })
            .withJHipsterGenerators()
            .withConfiguredBlueprint()
            .withBlueprintConfig({}),
        ).rejects.toThrow(`The JHipster NodeJS blueprint does not support ${refused}`);
      });
    });
  }

  for (const databaseType of ['cassandra', 'couchbase', 'neo4j', 'no']) {
    describe(`with ${databaseType} database type`, () => {
      it('should fail with an unsupported database type error', async () => {
        await expect(
          helpers
            .run(SUB_GENERATOR_NAMESPACE)
            .withJHipsterConfig({ databaseType, skipClient: true })
            .withOptions({ ignoreNeedlesError: true })
            .withJHipsterGenerators()
            .withConfiguredBlueprint()
            .withBlueprintConfig({}),
        ).rejects.toThrow(`The database type ${databaseType} is not supported by the JHipster NodeJS blueprint`);
      });
    });
  }

  describe('with oauth2', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({
          authenticationType: 'oauth2',
          skipClient: true,
        })
        .withOptions({
          ignoreNeedlesError: true,
        })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .withBlueprintConfig({});
    });

    it('should match the files snapshot', () => {
      expect(result.getStateSnapshot()).toMatchSnapshot();
    });

    it('should not generate built-in users', () => {
      result.assertFile(['server/src/auth/account.controller.ts', 'server/src/management/management.controller.ts']);
      result.assertNoFile([
        'server/src/users/user.entity.ts',
        'server/src/users/authority.entity.ts',
        'server/src/users/user.module.ts',
        'server/src/users/user.controller.ts',
        'server/src/users/public.user.controller.ts',
        'server/src/migrations/1570200490072-SeedUsersRoles.ts',
      ]);
      result.assertFileContent('server/src/management/management.module.ts', 'ManagementController');
      result.assertNoFileContent('server/src/auth/auth.module.ts', 'ManagementController');
    });
  });
  describe('with oauth2 and syncUserWithIdp', () => {
    it('should fail with an error telling the users are the ones of the identity provider', async () => {
      await expect(
        helpers
          .run(SUB_GENERATOR_NAMESPACE)
          .withJHipsterConfig({ authenticationType: 'oauth2', syncUserWithIdp: true, skipClient: true })
          .withOptions({ ignoreNeedlesError: true })
          .withJHipsterGenerators()
          .withConfiguredBlueprint()
          .withBlueprintConfig({}),
      ).rejects.toThrow('by design the backend keeps none of them: the JHipster NodeJS blueprint does not support syncUserWithIdp.');
    });
  });
  describe('with oauth2 and an entity related to User', () => {
    it('should fail with the error of JHipster, a relationship with User needing syncUserWithIdp', async () => {
      await expect(
        helpers
          .run(SUB_GENERATOR_NAMESPACE)
          .withJHipsterConfig({ authenticationType: 'oauth2', skipClient: true }, [
            {
              name: 'Preferences',
              changelogDate: '20200101000100',
              fields: [{ fieldName: 'weeklyGoal', fieldType: 'Integer' }],
              relationships: [
                {
                  relationshipName: 'owner',
                  otherEntityName: 'user',
                  relationshipType: 'many-to-one',
                  relationshipWithBuiltInEntity: true,
                },
              ],
            },
          ])
          .withOptions({ ignoreNeedlesError: true })
          .withJHipsterGenerators()
          .withConfiguredBlueprint()
          .withBlueprintConfig({}),
      ).rejects.toThrow(
        "Error at entity Preferences: relationships with built-in User entity is supported in oauth2 applications with database and '--sync-user-with-idp' option",
      );
    });
  });
  describe('with a module of a blueprint', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true })
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .withBlueprintConfig({})
        .withTask('postWriting', function ({ source }) {
          source.addModuleToAppModule({ moduleClass: 'SettingsModule', modulePath: 'settings/settings.module.ts' });
        });
    });

    it('should import it in the application module', () => {
      result.assertFileContent('server/src/app.module.ts', "import { SettingsModule } from './settings/settings.module.ts';");
      result.assertFileContent('server/src/app.module.ts', /imports: \[[\s\S]*SettingsModule,[\s\S]*\],\n {2}providers/);
    });
  });

  describe('with an entity whose name ends the one of another', () => {
    const entity = (name, changelogDate) => ({ name, changelogDate, fields: [{ fieldName: 'label', fieldType: 'String' }] });
    const userItem = entity('UserItem', '20200101000100');
    const item = entity('Item', '20200101000200');
    const generate = entities =>
      helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true }, entities)
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint();
    const regenerate = (entities = []) =>
      result
        .create(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true }, entities)
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .run();
    /** The modules of the entities the application module imports, then the ones it registers. */
    const modules = () => {
      const appModule = result.fs.read(join(result.cwd, 'server/src/app.module.ts'));
      return {
        imported: [...appModule.matchAll(/^import \{ (\w*ItemModule) \}/gm)].map(([, name]) => name).sort(),
        registered: [...appModule.matchAll(/^ +(\w*ItemModule),$/gm)].map(([, name]) => name).sort(),
      };
    };
    const both = { imported: ['ItemModule', 'UserItemModule'], registered: ['ItemModule', 'UserItemModule'] };

    it('should register both, the longer one first, once when generated again', async () => {
      await generate([userItem, item]);
      expect(modules()).toEqual(both);
      await regenerate();
      expect(modules()).toEqual(both);
    });

    it('should register both, the shorter one first', async () => {
      // JHipster sorts the entities by the date of their changelog.
      await generate([entity('Item', '20200101000000'), userItem]);
      expect(modules()).toEqual(both);
    });

    it('should register the shorter one added to a project having the longer one', async () => {
      await generate([userItem]);
      expect(modules()).toEqual({ imported: ['UserItemModule'], registered: ['UserItemModule'] });
      await regenerate([userItem, item]);
      expect(modules()).toEqual(both);
    });
  });

  describe('with the mails of a blueprint, without user management', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ authenticationType: 'oauth2', skipClient: true })
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .withBlueprintConfig({})
        .withTask('preparing', function ({ application }) {
          application.nodejsMail = true;
        });
    });

    it('should write the mail module, imported by the application module, without the account mails', () => {
      result.assertFile(['server/src/mail/mail.service.ts', 'server/src/mail/mail-settings.provider.ts']);
      result.assertNoFile('server/src/templates/mail/creationEmail.hbs');
      result.assertNoFileContent('server/src/mail/mail.service.ts', 'sendCreationEmail');
      result.assertFileContent('server/src/app.module.ts', "import { MailModule } from './mail/mail.module.ts';");
      result.assertJsonFileContent('server/package.json', { dependencies: { '@nestjs-modules/mailer': /./, handlebars: /./ } });
      result.assertFileContent('README.md', '### Mails');
      result.assertFileContent('README.md', 'by `MailService.sendMail`');
      result.assertNoFileContent('README.md', 'An account mail that cannot be sent');
    });
  });
  describe('without the rate limit, turned off by a blueprint', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true })
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .withBlueprintConfig({})
        .withTask('preparing', function ({ application }) {
          application.nodejsRateLimit = false;
        });
    });

    it('should write no limit, nor import it', () => {
      result.assertNoFile(['server/src/auth/rate-limit.ts', 'server/e2e/rate-limit.e2e-spec.ts']);
      for (const file of [
        'server/src/auth/auth.module.ts',
        'server/src/auth/user.jwt.controller.ts',
        'server/src/auth/account.controller.ts',
        'server/src/auth/registration.controller.ts',
      ]) {
        result.assertNoFileContent(file, /rate-limit|RateLimit/);
      }
      for (const file of [
        'server/src/config.ts',
        'server/src/config/application.yml',
        'server/src/config/application-dev.yml',
        'server/src/config/application-test.yml',
      ]) {
        result.assertNoFileContent(file, 'rate-limit');
      }
      result.assertNoFileContent('server/package.json', '@nestjs/throttler');
    });
  });

  describe('with the rate limit', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true })
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .withBlueprintConfig({});
    });

    it('should listen on this machine only in development', () => {
      result.assertFileContent('server/src/config/application-dev.yml', '\n  address: 127.0.0.1\n');
      for (const profile of ['prod', 'test']) {
        result.assertNoFileContent(`server/src/config/application-${profile}.yml`, '\n  address:');
      }
    });

    it('should limit the routes that log in or take a password or a key', () => {
      result.assertFile(['server/src/auth/rate-limit.ts', 'server/e2e/rate-limit.e2e-spec.ts']);
      result.assertFileContent('server/src/auth/auth.module.ts', 'RateLimitModule,');
      result.assertFileContent('server/src/auth/user.jwt.controller.ts', "@Post('/authenticate')\n  @RateLimited()");
      result.assertFileContent('server/src/auth/registration.controller.ts', '@RateLimited()');
      result.assertFileContent('server/package.json', '@nestjs/throttler');
    });

    it('should not limit the dev and test profiles, whose end-to-end tests log in many times from one address', () => {
      result.assertFileContent('server/src/config/application.yml', /rate-limit:\n {6}requests: 10\n/);
      for (const file of ['server/src/config/application-dev.yml', 'server/src/config/application-test.yml']) {
        result.assertFileContent(file, /rate-limit:\n(?: *#.*\n)* {6}requests: 0\n/);
      }
    });
  });

  describe('with the scripts of the root package.json changed by a blueprint', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true })
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .withBlueprintConfig({})
        .withTask('preparing', function ({ application }) {
          application.packageJsonScripts.start = 'npm run start:other';
        })
        .withTask('default', function ({ application }) {
          delete application.packageJsonScripts['test:server:e2e'];
          delete application.packageJsonScripts['docker:build'];
        });
    });

    it('should keep a script set at preparing and leave out the ones removed at default', () => {
      result.assertJsonFileContent('package.json', { scripts: { start: 'npm run start:other', 'build:app': 'npm run build -w server' } });
      result.assertNoFileContent('package.json', '"test:server:e2e"');
      result.assertNoFileContent('package.json', '"docker:build"');
    });
  });

  describe('with session', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({
          authenticationType: 'session',
          skipClient: true,
        })
        .withOptions({
          ignoreNeedlesError: true,
        })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .withBlueprintConfig({});
    });

    it('should generate the session login and the user management, without JWT nor OAuth2', () => {
      result.assertFile([
        'server/src/auth/user.session.controller.ts',
        'server/src/auth/csrf.middleware.ts',
        'server/src/auth/password.service.ts',
        'server/src/users/user.controller.ts',
        'server/e2e/session.e2e-spec.ts',
        'server/src/auth/session.entity.ts',
        'server/src/auth/session.store.ts',
        'server/src/migrations/1570200270082-CreateSessions.ts',
        'server/src/auth/persistent-token.entity.ts',
        'server/src/auth/remember-me.service.ts',
        'server/src/migrations/1570200270083-CreatePersistentTokens.ts',
      ]);
      result.assertNoFile([
        'server/src/auth/user.jwt.controller.ts',
        'server/src/auth/passport.jwt.strategy.ts',
        'server/src/auth/user.oauth2.controller.ts',
      ]);
      result.assertJsonFileContent('server/package.json', { dependencies: { 'express-session': /./, bcrypt: /./ } });
      result.assertNoJsonFileContent('server/package.json', { dependencies: { '@nestjs/jwt': /./ } });
      result.assertFileContent('server/src/auth/password.service.ts', 'jhipster.security.authentication.hash-salt-or-rounds');
      result.assertFileContent('server/src/config/application-secret-samples.yml', /session:\n\s+secret:/);
    });
  });
  describe('with skipUserManagement', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({
          skipUserManagement: true,
          skipClient: true,
        })
        .withOptions({
          ignoreNeedlesError: true,
        })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .withBlueprintConfig({});
    });

    it('should not depend on bcrypt, which only the passwords of the user management use', () => {
      result.assertNoFile(['server/src/auth/password.service.ts', 'server/src/auth/password-util.ts']);
      result.assertNoJsonFileContent('server/package.json', { dependencies: { bcrypt: /./ } });
      result.assertNoJsonFileContent('server/package.json', { devDependencies: { '@types/bcrypt': /./ } });
    });
  });
  describe('microservice with eureka', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({
          applicationType: 'microservice',
          authenticationType: 'jwt',
          serviceDiscoveryType: 'eureka',
          skipClient: true,
        })
        .withOptions({
          ignoreNeedlesError: true,
        })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .withBlueprintConfig({});
    });

    it('should register in the Eureka server of the defaultZone once the application listens', () => {
      result.assertFileContent(
        'server/src/registry/eureka.service.ts',
        "this.configService.get('eureka.client.service-url.defaultZone', { infer: true })",
      );
      result.assertFileContent('server/src/registry/eureka.service.ts', 'beforeApplicationShutdown');
      result.assertFileContent('server/src/app.module.ts', 'EurekaService,');
      result.assertFileContent('server/src/main.ts', /app\.listen\(port\)\);[\s\S]*app\.get\(EurekaService\)\.register\(listeningPort\)/);
      result.assertNoFileContent('server/src/main.ts', 'registerAsEurekaService');
    });
  });

  describe('microservice with consul', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({
          applicationType: 'microservice',
          authenticationType: 'jwt',
          serviceDiscoveryType: 'consul',
          skipClient: true,
        })
        .withOptions({
          ignoreNeedlesError: true,
        })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .withBlueprintConfig({});
    });

    it('should listen on every address in development, the registry and the other applications reaching it', () => {
      result.assertNoFileContent('server/src/config/application-dev.yml', '\n  address:');
    });

    it('should register in Consul with the health check of the application once it listens', () => {
      result.assertFileContent('server/src/registry/consul.service.ts', "discovery['health-check-path']");
      result.assertFileContent('server/src/registry/consul.service.ts', 'beforeApplicationShutdown');
      result.assertFileContent('server/src/app.module.ts', "import { ConsulModule } from './registry/consul.module.ts';");
      result.assertFileContent('server/src/app.module.ts', /ConsulModule,\s+\/\/ jhipster-needle-add-module-to-main /);
      result.assertFileContent('server/src/registry/consul.module.ts', 'exports: [ConsulService]');
      result.assertFileContent('server/src/main.ts', "import { ConsulService } from './registry/consul.service.ts';");
      result.assertFileContent('server/src/main.ts', /app\.listen\(port\)\);[\s\S]*app\.get\(ConsulService\)\.register\(listeningPort\)/);
      expect(result.fs.readJSON(join(result.cwd, 'server/package.json')).dependencies).toHaveProperty('consul');
      result.assertNoFile('server/src/registry/eureka.service.ts');
    });

    it('should write the properties of Consul in the configuration of every profile, of dev and of prod', () => {
      result.assertFileContent(
        'server/src/config/application.yml',
        /# CLOUD_CONSUL_ENABLED=true, at CLOUD_CONSUL_HOST and CLOUD_CONSUL_PORT\.\ncloud:\n {2}consul:\n {4}enabled: false\n/,
      );
      result.assertFileContent('server/src/config/application.yml', 'instance-id: jhipster:${random.value}');
      for (const profile of ['dev', 'prod']) {
        result.assertFileContent(
          `server/src/config/application-${profile}.yml`,
          /cloud:\n {2}consul:\n {4}discovery:\n {6}prefer-ip-address: true/,
        );
      }
      result.assertNoFileContent('server/src/config/application-test.yml', 'consul');
    });
  });

  describe('with the source API used for a profile the server does not have', () => {
    it('should refuse the properties of a profile without configuration, telling its file', async () => {
      await expect(
        helpers
          .run(SUB_GENERATOR_NAMESPACE)
          .withJHipsterConfig({ skipClient: true })
          .withOptions({ ignoreNeedlesError: true })
          .withJHipsterGenerators()
          .withConfiguredBlueprint()
          .withTask('postWriting', function ({ source }) {
            source.addNodeConfig({ profile: 'staging', config: { cloud: { enabled: true } } });
          }),
      ).rejects.toThrow('Unable to add properties to server/src/config/application-staging.yml');
    });
  });

  describe('with the source API used by a blueprint composing the server', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true })
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .withTask('postWriting', function ({ source }) {
          source.addMainListeningCode({ importStatement: "import { connect } from './desktop.ts';", code: 'connect(app);' });
          source.addNodeConfig({
            profile: 'prod',
            config: { jhipster: { security: { 'content-security-policy': "default-src 'self'" } } },
          });
          // One property of the file replaced, which merges it as a document, and a new one.
          source.addNodeConfig({
            profile: 'dev',
            config: { jhipster: { mail: { from: 'desktop@localhost' } }, desktop: { enabled: true } },
            comment: 'The desktop application.',
          });
        });
    });

    it('should write the comment of the properties merged into a configuration that has one of them', () => {
      const dev = 'server/src/config/application-dev.yml';
      result.assertFileContent(dev, 'from: desktop@localhost');
      result.assertFileContent(dev, '\n\n# The desktop application.\ndesktop:\n  enabled: true\n');
    });

    it('should run the code of a blueprint once the server listens, with its import', () => {
      result.assertFileContent('server/src/main.ts', /import \{ connect \} from '\.\/desktop\.ts';\n\/\/ jhipster-needle-add-main-import /);
      result.assertFileContent(
        'server/src/main.ts',
        /app\.listen\(port\)\);[\s\S]*connect\(app\);\n\s+\/\/ jhipster-needle-add-main-listening /,
      );
    });

    it('should merge the properties of a blueprint into the configuration of a profile, its other properties kept', () => {
      const prod = 'server/src/config/application-prod.yml';
      result.assertFileContent(prod, /jhipster:\n(?: {2}.*\n)* {2}security:\n {4}content-security-policy: default-src 'self'/);
      result.assertFileContent(prod, 'base-url: http://my-server-url-to-change # Modify according to your server');
    });
  });

  describe('jwt microservice', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({
          applicationType: 'microservice',
          authenticationType: 'jwt',
          skipClient: true,
        })
        .withOptions({
          ignoreNeedlesError: true,
        })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .withBlueprintConfig({});
    });

    it('should match the files snapshot', () => {
      expect(result.getStateSnapshot()).toMatchSnapshot();
    });

    it('should only validate the tokens, without users, authentication API nor account API', () => {
      result.assertFile(['server/src/auth/passport.jwt.strategy.ts']);
      result.assertNoFile([
        'server/src/auth/account.controller.ts',
        'server/src/users/user.entity.ts',
        'server/src/users/user.service.ts',
        'server/src/auth/user.jwt.controller.ts',
        'server/src/auth/password-util.ts',
        'server/src/auth/dto/user-login.dto.ts',
        'server/src/auth/dto/password-change.dto.ts',
      ]);
      result.assertNoFileContent('server/src/auth/passport.jwt.strategy.ts', 'AuthService');
    });
  });

  describe('microservice with a microfrontend', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({
          applicationType: 'microservice',
          baseName: 'notes',
          clientFramework: 'angular',
          microfrontend: true,
        })
        .withOptions({
          ignoreNeedlesError: true,
        })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .withBlueprintConfig({});
    });

    it('should wait for the microservice through its gateway, like JHipster Spring Boot', () => {
      expect(result.fs.readJSON(join(result.cwd, 'package.json')).scripts['ci:server:await']).toContain(
        'wait-on -t 180000 http-get://127.0.0.1:8080/services/notes/management/health/readiness ',
      );
    });
  });

  describe('with a text id the client gives and a readonly text', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true }, [
          {
            name: 'Country',
            changelogDate: '20240101000001',
            fields: [
              { fieldName: 'code', fieldType: 'String', options: { id: true } },
              { fieldName: 'region', fieldType: 'String', options: { readonly: true } },
            ],
          },
          { name: 'City', changelogDate: '20240101000002', fields: [{ fieldName: 'title', fieldType: 'String' }] },
        ])
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint();
    });

    it('should encode the text id in the paths of the generated tests, a number as it is', () => {
      const country = 'server/e2e/country.e2e-spec.ts';
      result.assertFileContent(country, '`/api/countries/${encodeURIComponent(entityMock.code)}`');
      result.assertFileContent(country, '`/api/countries/${encodeURIComponent(unknownId)}`');
      result.assertFileContent(country, 'expect(response.headers.location).toBe(`/api/countries/${encodeURIComponent(entityMock.code)}`)');
      result.assertFileContent('server/e2e/country.database.e2e-spec.ts', '`/api/countries/${encodeURIComponent(stored.code)}`');
      result.assertFileContent('server/e2e/city.e2e-spec.ts', '`/api/cities/${entityMock.id}`');
      result.assertNoFileContent('server/e2e/city.e2e-spec.ts', 'encodeURIComponent');
    });

    it('should check the text id at the create only, an existing record keeping its id', () => {
      result.assertNoFileContent('server/src/entities/country/dto/country.dto.ts', '@Matches');
      result.assertFileContent('server/src/entities/country/country.controller.ts', '.test(countryDTO.code)');
      result.assertNoFileContent('server/src/entities/city/city.controller.ts', '.test(cityDTO.');
    });

    it('should not validate the length of the readonly text, which a request does not write', () => {
      result.assertFileContent('server/src/entities/country/dto/country.dto.ts', /@Allow\(\)\s+@ApiProperty\([^\n]*region field/);
      // The one of a text a request writes.
      result.assertFileContent('server/src/entities/city/dto/city.dto.ts', /@MaxLength\(255\)\s+@ApiProperty\([^\n]*title field/);
    });
  });

  describe('with a generated id and a given one', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true }, [
          {
            name: 'Made',
            changelogDate: '20240101000000',
            fields: [{ fieldName: 'id', fieldType: 'UUID', options: { id: true } }],
          },
          {
            name: 'Given',
            changelogDate: '20240101000001',
            fields: [{ fieldName: 'code', fieldType: 'String', options: { id: true } }],
          },
        ])
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint();
    });

    it('should generate the id of a new record with a null one, and keep the one a client gives', () => {
      result.assertFileContent('server/src/entities/made/made.service.ts', 'entity.id ??= undefined;');
      result.assertNoFileContent('server/src/entities/given/given.service.ts', '??= undefined');
      result.assertFileContent('server/e2e/made.database.e2e-spec.ts', 'should create a record with a null id');
      result.assertNoFileContent('server/e2e/given.database.e2e-spec.ts', 'should create a record with a null');
    });
  });

  describe('with the authorities of the entities', () => {
    const entities = [
      {
        name: 'Report',
        changelogDate: '20240101000001',
        entityAuthority: 'ROLE_MANAGER',
        entityReadAuthority: 'ROLE_USER',
        fields: [{ fieldName: 'title', fieldType: 'String' }],
      },
      { name: 'Note', changelogDate: '20240101000002', fields: [{ fieldName: 'title', fieldType: 'String' }] },
    ];

    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true }, entities)
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint();
    });

    it('should prepare the roles of the endpoints, like the @PreAuthorize of JHipster Spring Boot', () => {
      expect(result.entities.Report).toMatchObject({
        nodejsWriteRoles: "'ROLE_MANAGER'",
        nodejsReadRoles: "'ROLE_MANAGER', 'ROLE_USER'",
        nodejsReadOnlyRoles: "'ROLE_USER'",
      });
      // An entity declaring no authority has the one JHipster gives it: none, or its default.
      const { entityAuthority } = result.entities.Note;
      const noteRoles = entityAuthority ? `'${entityAuthority}'` : undefined;
      expect(result.entities.Note).toMatchObject({ nodejsWriteRoles: noteRoles, nodejsReadRoles: noteRoles });
      // The built-in Authority is an admin entity.
      expect(result.entities.Authority).toMatchObject({ nodejsWriteRoles: "'ROLE_ADMIN'", nodejsReadOnlyRoles: undefined });
    });
  });

  describe.each([
    ['angular', false],
    ['react', false],
    ['vue', false],
    ['no', true],
  ])('with the client %s', (clientFramework, skipClient) => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ clientFramework })
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .withBlueprintConfig({});
    });

    it('should give the built-in Authority the screens of a client of JHipster, which its user management uses', () => {
      expect(result.entities.Authority.skipClient).toBe(skipClient);
    });
  });

  describe('with many relationships to an entity of a unique field', () => {
    // JHipster keeps the unique values of a field for the whole generation: the relationship tests draw their own.
    const owner = {
      name: 'Owner',
      changelogDate: '20240101000000',
      fields: [{ fieldName: 'name', fieldType: 'String', fieldValidateRules: ['required', 'unique'] }],
    };
    const related = Array.from({ length: 7 }, (_, index) => ({
      name: `Item${index}`,
      changelogDate: `2024010100000${index + 1}`,
      fields: [{ fieldName: 'title', fieldType: 'String' }],
      relationships: [{ relationshipName: 'owner', otherEntityName: 'owner', relationshipType: 'many-to-one', otherEntityField: 'name' }],
    }));

    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true }, [owner, ...related])
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint();
    });

    it('should give the related record of every relationship test its own value of the unique field', () => {
      const names = related.map(({ name }) => {
        const [owner] = result.entities[name].relationships;
        expect(owner.nodejsRelatedValues).toMatchObject({ name: expect.any(String) });
        return owner.nodejsRelatedValues.name;
      });
      expect(new Set(names).size).toBe(related.length);
    });
  });

  describe('with required relationships to an entity of a unique field', () => {
    const owner = {
      name: 'Owner',
      changelogDate: '20240101000000',
      fields: [{ fieldName: 'name', fieldType: 'String', fieldValidateRules: ['required', 'unique'] }],
    };
    const related = Array.from({ length: 3 }, (_, index) => ({
      name: `Item${index}`,
      changelogDate: `2024010100000${index + 1}`,
      fields: [{ fieldName: 'title', fieldType: 'String' }],
      relationships: [
        {
          relationshipName: 'owner',
          otherEntityName: 'owner',
          relationshipType: 'many-to-one',
          otherEntityField: 'name',
          relationshipValidateRules: ['required'],
        },
      ],
    }));

    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true }, [owner, ...related])
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint();
    });

    it('should write the sample of the entity, with its unique field', () => {
      result.assertFileContent(
        'server/e2e/samples/owner.test-samples.ts',
        /export const sampleWithNewData: Record<string, any> = \{"name":"[^"]+"/,
      );
    });

    it('should reference the sample of the owner stored once from the samples of the other entities', () => {
      for (const { name } of related) {
        const samples = `server/e2e/samples/item-${name.slice(-1)}.test-samples.ts`;
        result.assertFileContent(samples, "import * as ownerSamples from './owner.test-samples.ts';");
        result.assertFileContent(samples, 'owner: { id: (await ownerSamples.storedSample(app)).id },');
      }
    });

    it('should send the references of the required relationships from the database tests', () => {
      result.assertFileContent(
        'server/e2e/item-0.database.e2e-spec.ts',
        "import * as item0Samples from './samples/item-0.test-samples.ts';",
      );
      result.assertFileContent(
        'server/e2e/item-0.database.e2e-spec.ts',
        '.send({ ...createdValues, ...(await item0Samples.requiredReferences(app)) })',
      );
    });
  });
  describe('with a relationship of an entity to itself', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true }, [
          {
            name: 'Member',
            changelogDate: '20200101000100',
            fields: [{ fieldName: 'name', fieldType: 'String', fieldValidateRules: ['required'] }],
            relationships: [
              { relationshipName: 'mentor', otherEntityName: 'member', relationshipType: 'many-to-one' },
              {
                relationshipName: 'team',
                otherEntityName: 'team',
                relationshipType: 'many-to-one',
                relationshipValidateRules: ['required'],
              },
            ],
          },
          {
            name: 'Team',
            changelogDate: '20200101000200',
            fields: [{ fieldName: 'name', fieldType: 'String' }],
          },
        ])
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .withBlueprintConfig({});
    });

    it('should import the samples of the entity once in its database end-to-end test', () => {
      const spec = 'server/e2e/member.database.e2e-spec.ts';
      result.assertFileContent(spec, "import * as memberSamples from './samples/member.test-samples.ts';");
      result.assertNoFileContent(spec, /import \* as memberSamples from[\s\S]*import \* as memberSamples from/);
    });
  });
  describe('with filter, like the jpaMetamodelFiltering of JHipster Spring Boot', () => {
    const country = {
      name: 'Country',
      changelogDate: '20240101000000',
      jpaMetamodelFiltering: true,
      fields: [{ fieldName: 'name', fieldType: 'String' }],
    };
    const region = {
      name: 'Region',
      changelogDate: '20240101000001',
      jpaMetamodelFiltering: true,
      fields: [
        { fieldName: 'name', fieldType: 'String' },
        { fieldName: 'population', fieldType: 'Long' },
        { fieldName: 'founded', fieldType: 'Instant' },
        { fieldName: 'coastal', fieldType: 'Boolean' },
        { fieldName: 'code', fieldType: 'UUID' },
        { fieldName: 'area', fieldType: 'Float' },
        { fieldName: 'flag', fieldType: 'byte[]', fieldTypeBlobContent: 'image' },
      ],
      relationships: [
        { relationshipName: 'country', otherEntityName: 'country', relationshipType: 'many-to-one' },
        { relationshipName: 'neighbour', otherEntityName: 'country', relationshipType: 'many-to-many' },
      ],
    };
    const city = { name: 'City', changelogDate: '20240101000002', fields: [{ fieldName: 'name', fieldType: 'String' }] };

    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true }, [country, region, city])
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint();
    });

    it('should write the criteria shared by the entities', () => {
      result.assertFile(['server/src/common/database/criteria.ts', 'server/src/common/database/criteria.spec.ts']);
    });

    it('should declare the properties of the criteria on the entity by their kind, a relationship by the id of the related record', () => {
      const entity = 'server/src/entities/region/region.entity.ts';
      result.assertFileContent(entity, "import { Filterable } from '../../common/database/criteria.ts';");
      result.assertFileContent(entity, /@Filterable\(\{ kind: 'range', type: 'number' \}\)\n\s+id\?: number;/);
      result.assertFileContent(entity, /@Filterable\(\{ kind: 'string', type: 'string' \}\)\n\s+name\?: string;/);
      result.assertFileContent(entity, /@Filterable\(\{ kind: 'range', type: 'number' \}\)\n\s+population\?: number;/);
      result.assertFileContent(entity, /@Filterable\(\{ kind: 'range', type: 'date' \}\)\n\s+founded\?: Date;/);
      result.assertFileContent(entity, /@Filterable\(\{ kind: 'equality', type: 'boolean' \}\)\n\s+coastal\?: boolean;/);
      // A UUID, which the lists of JHipster do not sort by.
      result.assertFileContent(entity, /@Filterable\(\{ kind: 'equality', type: 'uuid' \}\)\n\s+@NotSortable\(\)\n\s+code\?: string;/);
      result.assertFileContent(entity, /@Filterable\(\{ kind: 'range', type: 'number' \}\)\n\s+country\?: Relation<Country>;/);
      // Like JHipster Spring Boot, no filter of a binary blob nor of its content type.
      result.assertNoFileContent(entity, /@Filterable\([^)]*\)\n\s+flag\?/);
      result.assertFileContent(entity, /@Column\(\{ name: 'flag_content_type', nullable: true \}\)\n\s+flagContentType\?: string;/);
      result.assertNoFileContent(entity, /@Filterable\([^)]*\)\n\s+flagContentType\?/);
      // A relationship to many records by the name of one of them, from both sides.
      result.assertFileContent(entity, /@Filterable\(\{ kind: 'range', type: 'number', name: 'neighbourId' \}\)\n\s+neighbours\?/);
      result.assertFileContent(entity, '@ManyToMany(() => Country, other => other.regionAsNeighbours)');
      result.assertFileContent('server/src/entities/country/country.entity.ts', '@ManyToMany(() => Region, other => other.neighbours)');
    });

    it('should normalize a UUID in the requests', () => {
      result.assertFileContent('server/src/entities/region/dto/region.dto.ts', /@Transform\(lowerCaseUuid\)\n\s+@IsUUID\(\)/);
      result.assertFile(['server/src/common/uuid.ts', 'server/src/common/uuid.spec.ts']);
    });

    it('should put the UUIDs a former version stored in lower case', () => {
      result.assertFileContent(
        'server/src/migrations/1570200490073-LowerCaseUuids.ts',
        "{ table: 'region', column: 'code', unique: false },",
      );
      result.assertFileContent('server/src/orm.config.ts', /SeedUsersRoles1570200490072,\n\s+LowerCaseUuids1570200490073,/);
    });

    it('should filter the list by the criteria, without the count route no generated client calls', () => {
      const controller = 'server/src/entities/region/region.controller.ts';
      result.assertFileContent(controller, '@Criteria(Region) where: FindOptionsWhere<Region>,');
      result.assertNoFileContent(controller, "@Get('/count')");
      result.assertNoFileContent('server/src/entities/region/region.service.ts', 'async count(');
    });

    it('should test the criteria of every property on the database', () => {
      result.assertFileContent('server/e2e/region.database.e2e-spec.ts', '"name": "countryId",');
      result.assertFileContent('server/e2e/region.database.e2e-spec.ts', '"approximate": true');
    });

    it('should not filter the lists of an entity without filter', () => {
      result.assertNoFileContent('server/src/entities/city/city.controller.ts', 'criteriaWhere');
      result.assertNoFileContent('server/src/entities/city/city.entity.ts', 'Filterable');
      result.assertNoFileContent('server/src/entities/city/city.controller.ts', "@Get('/count')");
    });
  });

  describe('with a read-only entity', () => {
    const country = {
      name: 'Country',
      changelogDate: '20240101000000',
      readOnly: true,
      fields: [{ fieldName: 'name', fieldType: 'String', fieldValidateRules: ['required'] }],
    };
    const region = {
      name: 'Region',
      changelogDate: '20240101000001',
      fields: [{ fieldName: 'name', fieldType: 'String' }],
      relationships: [
        { relationshipName: 'country', otherEntityName: 'country', relationshipType: 'many-to-one', relationshipValidateRules: 'required' },
      ],
    };

    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true }, [country, region])
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint();
    });

    it('should write no endpoint nor service method that writes', () => {
      const controller = 'server/src/entities/country/country.controller.ts';
      result.assertFileContent(controller, "@Get('/')");
      result.assertFileContent(controller, "@Get('/:id')");
      result.assertNoFileContent(controller, /PostMethod|@Put|@Patch|@Delete|JsonBody|ENTITY_NAME/);
      const service = 'server/src/entities/country/country.service.ts';
      result.assertFileContent(service, 'async findAndCount(');
      result.assertNoFileContent(service, /async (save|update|deleteById)\(/);
      result.assertNoFileContent('server/src/entities/country/country.mapper.ts', 'fromDTOtoEntity');
    });

    it('should test that its methods that write are not supported, with its records stored in the database', () => {
      result.assertFileContent('server/e2e/country.e2e-spec.ts', '/POST, /PUT, /PATCH and /DELETE countries are methods not supported');
      result.assertFile('server/e2e/read-only-records.ts');
      result.assertNoFileContent('server/e2e/country.database.e2e-spec.ts', '.post(');
      result.assertFileContent('server/e2e/region.database.e2e-spec.ts', "storeReadOnly(app, Country, '/api/countries',");
    });

    it('should leave out the browser tests creating a record that requires a read-only one', () => {
      expect(result.entities.Region.e2eSkipCreateTest).toBe(true);
      expect(result.entities.Country.e2eSkipCreateTest).toBeUndefined();
    });

    it('should have no migration of the UUIDs without one', () => {
      result.assertNoFile('server/src/migrations/1570200490073-LowerCaseUuids.ts');
      result.assertNoFileContent('server/src/orm.config.ts', 'LowerCaseUuids');
    });

    it('should keep the ones of the other entities', () => {
      result.assertFileContent('server/src/entities/region/region.controller.ts', "@PostMethod('/')");
      result.assertFileContent('server/src/entities/region/region.service.ts', 'async save(');
    });
  });

  describe('with a relationship named like an audit field', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true }, [
          {
            name: 'Made',
            changelogDate: '20240101000000',
            fields: [{ fieldName: 'id', fieldType: 'UUID', options: { id: true } }],
            relationships: [{ relationshipName: 'createdBy', otherEntityName: 'user', relationshipType: 'many-to-one' }],
          },
          {
            name: 'Given',
            changelogDate: '20240101000001',
            fields: [{ fieldName: 'code', fieldType: 'String', options: { id: true } }],
          },
          {
            name: 'Declared',
            changelogDate: '20240101000002',
            fields: ['createdBy', 'lastModifiedBy', 'lastModifiedDate', 'undeclared'].map(fieldName => ({
              fieldName,
              fieldType: 'String',
            })),
          },
        ])
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint();
    });

    it('should test the audit fields that are no name of the entity', () => {
      result.assertFileContent('server/e2e/made.database.e2e-spec.ts', '/"(createdDate|lastModifiedBy|lastModifiedDate)":/');
      result.assertFileContent('server/e2e/given.database.e2e-spec.ts', '/"(createdBy|createdDate|lastModifiedBy|lastModifiedDate)":/');
    });

    it('should send a partial update a property the entity does not declare', () => {
      result.assertFileContent('server/e2e/made.e2e-spec.ts', / lastModifiedBy: '/);
      result.assertFileContent('server/e2e/declared.e2e-spec.ts', / undeclared2: '/);
    });
  });

  describe('with relationships to an entity some readers cannot read', () => {
    const mapper = 'server/src/entities/visit/visit.mapper.ts';
    const entity = 'server/src/entities/visit/visit.entity.ts';
    const run = annotations =>
      helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true }, [
          {
            name: 'Patient',
            changelogDate: '20240101000000',
            annotations: { entityAuthority: 'ROLE_ADMIN' },
            fields: [
              { fieldName: 'history', fieldType: 'String' },
              { fieldName: 'name', fieldType: 'String' },
            ],
          },
          {
            name: 'Visit',
            changelogDate: '20240101000001',
            annotations,
            pagination: 'pagination',
            fields: [{ fieldName: 'note', fieldType: 'String' }],
            relationships: [
              { relationshipName: 'patient', otherEntityName: 'patient', otherEntityField: 'name', relationshipType: 'many-to-one' },
              {
                relationshipName: 'guest',
                otherEntityName: 'patient',
                relationshipType: 'many-to-many',
                relationshipSide: 'left',
              },
            ],
          },
        ])
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint();
    const readersWarnings = () => warnings().filter(warning => warning.includes('@EntityReadAuthority'));

    describe('of an entity declaring who only reads it', () => {
      beforeAll(() => run({ entityAuthority: 'ROLE_ADMIN', entityReadAuthority: 'ROLE_USER' }));

      it('should give the related records by what the relationships show only', () => {
        result.assertFileContent(mapper, "patient: relatedOf(entity.patient, ['id', 'name'])");
        result.assertFileContent(mapper, "guests: entity.guests?.map(related => relatedOf(related, ['id']))");
      });

      it('should sort the lists by it only', () => {
        result.assertFileContent(entity, "import { NotSortable } from '../../common/sortable-properties.ts';");
        result.assertFileContent(entity, /@NotSortable\(\{ except: \['id', 'name'\] \}\)\s+patient\?:/);
        result.assertFileContent('server/e2e/visit.e2e-spec.ts', '?sort=patient.name,desc');
        result.assertFileContent('server/e2e/visit.e2e-spec.ts', '?sort=patient.history,asc');
      });

      it('should warn of it', () => {
        expect(readersWarnings()).toEqual([
          'Entity Visit returns only the id and the name of its patient relationship to ROLE_USER, who cannot read the entity Patient: the id and the name may be private too. To let them read it, add them to the @EntityReadAuthority of Patient; not to return it, restrict who reads Visit or remove the relationship.',
          expect.stringContaining('returns only the id of its guest relationship to ROLE_USER'),
        ]);
      });
    });

    describe('of an entity declaring none', () => {
      beforeAll(() => run({}));

      it('should only warn of it', () => {
        result.assertNoFileContent(mapper, 'relatedOf');
        result.assertNoFileContent(entity, 'NotSortable');
        expect(readersWarnings()).toEqual([
          expect.stringContaining(
            'Entity Visit returns all of its patient relationship to ROLE_USER, who cannot read the entity Patient. To',
          ),
          expect.stringContaining('returns all of its guest relationship'),
        ]);
      });
    });
  });

  describe('with the @NotSortable annotation of the JDL, like JHipster Spring Boot', () => {
    const country = { name: 'Country', changelogDate: '20240101000000', fields: [{ fieldName: 'name', fieldType: 'String' }] };
    const region = {
      name: 'Region',
      changelogDate: '20240101000001',
      // A list with pagination, which reads the sort: without it, like JHipster Spring Boot, the list reads none.
      pagination: 'pagination',
      fields: [
        { fieldName: 'name', fieldType: 'String' },
        { fieldName: 'secret', fieldType: 'String', options: { notSortable: true } },
        { fieldName: 'flag', fieldType: 'byte[]', fieldTypeBlobContent: 'image' },
        { fieldName: 'description', fieldType: 'TextBlob' },
        { fieldName: 'code', fieldType: 'UUID' },
      ],
      relationships: [
        { relationshipName: 'country', otherEntityName: 'country', relationshipType: 'many-to-one' },
        { relationshipName: 'capital', otherEntityName: 'country', relationshipType: 'one-to-one', options: { notSortable: true } },
      ],
    };

    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true }, [country, region])
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint();
    });

    it('should mark @NotSortable what the lists of JHipster do not sort by (fieldSupportsSortBy) and the relationships the JDL marks', () => {
      const entity = 'server/src/entities/region/region.entity.ts';
      result.assertFileContent(entity, "import { NotSortable } from '../../common/sortable-properties.ts';");
      result.assertFileContent(entity, /@NotSortable\(\)\n\s+secret\?: string;/);
      result.assertFileContent(entity, /@NotSortable\(\)\n\s+flag\?: /);
      result.assertFileContent(entity, /@NotSortable\(\)\n\s+code\?: string;/);
      result.assertFileContent(entity, /@NotSortable\(\)\n\s+capital\?: Relation<Country>;/);
      // A TextBlob is a text, and the relationship the JDL does not mark stays sortable.
      result.assertNoFileContent(entity, /@NotSortable\(\)\n\s+description\?/);
      result.assertNoFileContent(entity, /@NotSortable\(\)\n\s+country\?/);
    });

    it('should not mark an entity without what cannot be sorted by', () => {
      result.assertNoFileContent('server/src/entities/country/country.entity.ts', 'NotSortable');
    });

    it('should test the sort by a relationship the JDL does not mark', () => {
      result.assertFileContent('server/e2e/region.e2e-spec.ts', '/api/regions?sort=country.name,desc');
    });
  });

  describe('with filter on MongoDB', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true, databaseType: 'mongodb' }, [
          {
            name: 'Note',
            changelogDate: '20240101000000',
            jpaMetamodelFiltering: true,
            fields: [{ fieldName: 'title', fieldType: 'String' }],
          },
        ])
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint();
    });

    it('should not filter the lists, like JHipster Spring Boot needing a SQL database', () => {
      result.assertNoFile('server/src/common/database/criteria.ts');
      result.assertNoFileContent('server/src/entities/note/note.controller.ts', 'criteriaWhere');
      result.assertJsonFileContent('.jhipster/Note.json', { jpaMetamodelFiltering: false });
    });
  });

  describe('entity validators', () => {
    const bookEntity = {
      name: 'Book',
      changelogDate: '20261012000000',
      fields: [
        { fieldName: 'title', fieldType: 'String', fieldValidateRules: ['required', 'maxlength'], fieldValidateRulesMaxlength: 50 },
        { fieldName: 'isbn', fieldType: 'String', fieldValidateRules: ['pattern'], fieldValidateRulesPattern: '^\\d{3}-[0-9]{6}$' },
        {
          fieldName: 'pages',
          fieldType: 'Integer',
          fieldValidateRules: ['min', 'max'],
          fieldValidateRulesMin: 1,
          fieldValidateRulesMax: 5000,
        },
        { fieldName: 'genre', fieldType: 'Genre', fieldValues: 'NOVEL,ESSAY' },
        { fieldName: 'secondGenre', fieldType: 'Genre', fieldValues: 'NOVEL,ESSAY' },
        { fieldName: 'format', fieldType: 'BookFormat', fieldValues: 'PAPER (paper_book),EBOOK', fieldValidateRules: ['required'] },
        { fieldName: 'cover', fieldType: 'byte[]', fieldTypeBlobContent: 'image', fieldValidateRules: ['required'] },
      ],
    };

    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true }, [
          bookEntity,
          {
            name: 'Magazine',
            changelogDate: '20261012000100',
            fields: [{ fieldName: 'format', fieldType: 'BookFormat', fieldValues: 'PAPER (paper_book),EBOOK' }],
          },
        ])
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint();
    });

    it('should anchor the pattern of a field, like Bean Validation @Pattern', () => {
      result.assertFileContent('server/src/entities/book/dto/book.dto.ts', String.raw`@Matches("^(?:^\\d{3}-[0-9]{6}$)$")`);
      result.assertNoFileContent('server/src/entities/book/dto/book.dto.ts', 'undefined');
    });

    it('should validate a required blob, so the whitelist of the ValidationPipe keeps it, as base64 like JHipster Spring Boot', () => {
      result.assertFileContent(
        'server/src/entities/book/dto/book.dto.ts',
        /@IsNotEmpty\(\)\s+@IsBase64\(\{\}, UNREADABLE\)\s+@ApiProperty\([^)]*\)\s+cover!/,
      );
    });

    it('should write each enum of the application once, its values by their name, imported once by each entity using it', () => {
      result.assertFileContent(
        'server/src/entities/enumeration/book-format.ts',
        /export enum BookFormat \{\s+PAPER = 'PAPER',\s+EBOOK = 'EBOOK',?\s+\}/,
      );
      result.assertFileContent('server/src/entities/enumeration/genre.ts', "NOVEL = 'NOVEL'");
      for (const file of ['book/book.entity.ts', 'book/dto/book.dto.ts']) {
        const contents = result.getSnapshot(snapshotFile => snapshotFile.path.endsWith(file));
        const [{ contents: text }] = Object.values(contents);
        expect(text.match(/import \{ Genre \} from/g)).toHaveLength(1);
        expect(text.match(/import \{ BookFormat \} from/g)).toHaveLength(1);
      }
      result.assertFileContent(
        'server/src/entities/magazine/magazine.entity.ts',
        "import { BookFormat } from '../enumeration/book-format.ts';",
      );
    });

    it('should refuse a value out of an enum, like the JSON deserialization of Spring Boot', () => {
      result.assertFileContent('server/src/entities/book/dto/book.dto.ts', /@IsOptional\(\)\s+@IsEnum\(Genre\)/);
      result.assertFileContent('server/src/entities/book/dto/book.dto.ts', /@IsNotEmpty\(\)\s+@IsEnum\(BookFormat\)/);
      result.assertFileContent('server/e2e/book.e2e-spec.ts', "genre: 'NOT_A_GENRE'");
      result.assertFileContent('server/src/entities/book/book.entity.ts', 'enum: Genre, nullable: true })');
      result.assertFileContent('server/src/entities/book/book.entity.ts', 'enum: BookFormat })');
    });

    it('should accept a missing value of an optional validated field', () => {
      expect(result.getSnapshot('**/book.dto.ts')).toMatchSnapshot();
    });
  });

  describe('with a built-in entity of a blueprint, like the layers of JHipster', () => {
    const screen = {
      name: 'Screen',
      builtIn: true,
      changelogDate: '20240101000000',
      fields: [{ fieldName: 'title', fieldType: 'String' }],
    };
    const panel = {
      name: 'Panel',
      builtIn: true,
      changelogDate: '20240101000001',
      entityRestLayer: false,
      fields: [{ fieldName: 'title', fieldType: 'String' }],
    };

    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true }, [screen, panel])
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint();
    });

    it('should write a built-in entity without layers declared like an entity of the JDL, in its feature module', () => {
      result.assertFile([
        'server/src/entities/screen/screen.entity.ts',
        'server/src/entities/screen/screen.service.ts',
        'server/src/entities/screen/screen.controller.ts',
        'server/e2e/screen.e2e-spec.ts',
        'server/e2e/screen.database.e2e-spec.ts',
      ]);
      result.assertFileContent('server/src/app.module.ts', 'ScreenModule');
    });

    it('should write the REST layer only with entityRestLayer', () => {
      result.assertFile(['server/src/entities/panel/panel.entity.ts', 'server/src/entities/panel/panel.service.ts']);
      result.assertNoFile(['server/src/entities/panel/panel.controller.ts', 'server/e2e/panel.e2e-spec.ts']);
      result.assertNoFileContent('server/src/entities/panel/panel.module.ts', 'PanelController');
    });

    it('should keep the files of User and Authority in the users module', () => {
      result.assertFile(['server/src/users/user.entity.ts', 'server/src/users/authority.entity.ts']);
      result.assertNoFile(['server/src/entities/user/user.entity.ts', 'server/src/entities/authority/authority.entity.ts']);
    });
  });

  describe('with a relationship to the built-in Authority', () => {
    const book = {
      name: 'Book',
      changelogDate: '20240101000000',
      fields: [{ fieldName: 'title', fieldType: 'String' }],
      relationships: [
        { relationshipName: 'authority', otherEntityName: 'authority', relationshipType: 'many-to-many', otherEntityField: 'name' },
      ],
    };

    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true }, [book])
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint();
    });

    it('should store an authority of the test in the relationship test', () => {
      result.assertFileContent('server/e2e/book.database.e2e-spec.ts', 'ROLE_BOOK_AUTHORIT');
    });
  });

  describe('entity column types', () => {
    // The entities are shared by the prod database and by better-sqlite3 (dev and test).
    const sampleEntity = {
      name: 'Sample',
      changelogDate: '20261007000000',
      fields: [
        { fieldName: 'count', fieldType: 'Integer' },
        { fieldName: 'big', fieldType: 'Long' },
        { fieldName: 'ratio', fieldType: 'Float' },
        { fieldName: 'rate', fieldType: 'Double' },
        { fieldName: 'amount', fieldType: 'BigDecimal' },
        { fieldName: 'day', fieldType: 'LocalDate' },
        { fieldName: 'active', fieldType: 'Boolean' },
        { fieldName: 'level', fieldType: 'Level', fieldValues: 'LOW,HIGH' },
        { fieldName: 'photo', fieldType: 'byte[]', fieldTypeBlobContent: 'image' },
        { fieldName: 'notes', fieldType: 'byte[]', fieldTypeBlobContent: 'text' },
      ],
    };

    for (const prodDatabaseType of ['postgresql', 'mysql', 'mssql', 'oracle']) {
      describe(`with ${prodDatabaseType}`, () => {
        beforeAll(async function () {
          await helpers
            .run(SUB_GENERATOR_NAMESPACE)
            .withJHipsterConfig({ prodDatabaseType, skipClient: true }, [sampleEntity])
            .withOptions({ ignoreNeedlesError: true })
            .withJHipsterGenerators()
            .withConfiguredBlueprint();
        });

        it('should generate column types valid on the prod database and on SQLite', () => {
          expect(result.getSnapshot('**/sample.entity.ts')).toMatchSnapshot();
        });

        if (prodDatabaseType === 'mssql') {
          it('should keep the instants in UTC', () => {
            result.assertFileContent('server/src/orm.config.ts', 'options: { useUTC: true },');
            result.assertFileContent('server/src/orm.config.ts', 'prepareMssql(dataSource);');
            result.assertFileContent('server/src/app.module.ts', 'dataSourceFactory: createDataSource,');
            result.assertFileContent('server/ormconfig.ts', 'export default await createDataSource({');
          });
        } else {
          it('should not write what SQL Server needs', () => {
            result.assertNoFile('server/src/common/database/mssql.ts');
            result.assertNoFileContent('server/src/orm.config.ts', 'prepareMssql');
          });
        }

        if (prodDatabaseType === 'oracle') {
          it('should connect to the service of the database, and create the data source keeping the names of the join tables', () => {
            result.assertFileContent('server/src/orm.config.ts', 'serviceName: database,');
            result.assertFileContent('server/src/orm.config.ts', 'prepareOracle(dataSource);');
            result.assertFileContent('server/src/common/database/oracle.ts', 'driver.maxAliasLength = 128;');
            result.assertFileContent('server/src/app.module.ts', 'dataSourceFactory: createDataSource,');
            result.assertFileContent('server/ormconfig.ts', 'export default await createDataSource({');
          });

          it('should keep the time zone of the instants, and compare the dates in the format of the requests', () => {
            result.assertFileContent('server/src/common/database/oracle.ts', "const INSTANT = 'timestamp with local time zone';");
            result.assertFileContent('server/src/orm.config.ts', 'extra: { sessionCallback: prepareOracleSession },');
          });

          it('should not sort by a long text', () => {
            result.assertFileContent('server/src/entities/sample/sample.entity.ts', /@NotSortable\(\)\n\s+\w+\??!?: string;/);
          });
        } else {
          it('should not write what Oracle needs', () => {
            result.assertNoFile('server/src/common/database/oracle.ts');
            result.assertNoFileContent('server/src/orm.config.ts', 'racle');
          });
        }
      });
    }
  });
  describe('with the initial users of a blueprint', () => {
    const migration = 'server/src/migrations/1570200490072-SeedUsersRoles.ts';

    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true })
        .withSharedApplication({
          initialUsers: [
            {
              login: 'Owner',
              firstName: 'The',
              lastName: 'Owner',
              email: 'owner@example.com',
              activated: false,
              roles: ['ADMIN', 'OWNER'],
              profiles: { 'secret-samples': { password: 'known' }, test: { activated: true } },
            },
            {
              login: 'hashed',
              firstName: 'A',
              lastName: 'Hash',
              email: 'hashed@example.com',
              passwordHash: '$2y$10$hash',
              roles: ['USER'],
            },
          ],
        })
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint();
    });

    it('should create the application with them, their access in the active profiles', () => {
      result.assertFileContent(migration, /login: "owner",[^}]*"activated":false,\n\s+authorities: \["ROLE_ADMIN","ROLE_OWNER"\],/);
      result.assertFileContent(migration, 'profiles: {"secret-samples":{"password":"known"},"test":{"activated":true}},');
      result.assertFileContent(migration, '"passwordHash":"$2b$10$hash",');
      result.assertFileContent(migration, 'initialUsers.map(inActiveProfiles).map(');
      result.assertFile(['server/src/migrations/support/initial-users.ts', 'server/src/migrations/support/initial-users.spec.ts']);
      result.assertNoFileContent(migration, 'login: "admin"');
    });

    it('should log in with the one that can in the test profile', () => {
      result.assertFileContent('server/e2e/app.e2e-spec.ts', /username: "owner",\n\s+password: "known",/);
      result.assertFileContent('server/e2e/app.e2e-spec.ts', 'username: "OWNER@EXAMPLE.COM"');
    });
  });
  describe('with the default initial users', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true, enableTranslation: false })
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint();
    });

    it('should create the administrator and the user, their passwords encoded by the application', () => {
      const migration = 'server/src/migrations/1570200490072-SeedUsersRoles.ts';
      result.assertFileContent(
        migration,
        /login: "admin",[^}]*"activated":true,"password":"admin",\n\s+authorities: \["ROLE_ADMIN","ROLE_USER"\],/,
      );
      result.assertFileContent(migration, /login: "user",[^}]*"password":"user",\n\s+authorities: \["ROLE_USER"\],/);
      result.assertNoFileContent(migration, /"passwordHash"|isProfileActive/);
    });

    it('should tell the administrator that the mail of a created user was not sent, without translation', () => {
      result.assertFileContent('server/src/users/user.controller.ts', 'await this.mailService.sendCreationEmail(created);');
      result.assertFileContent(
        'server/src/users/user.controller.ts',
        'The user is created, but its creation email was not sent. ${mailError.detail}.',
      );
      result.assertNoFileContent('server/src/mail/mail.service.ts', 'failureReason');
    });
  });
  describe('upgrading an oauth2 application generated by a former version', () => {
    const oldFiles = [
      'server/scripts/entrypoint.sh',
      'server/src/client/header-util.ts',
      'server/src/client/request.ts',
      'server/src/client/interceptors/logging.interceptor.ts',
      'server/src/web/rest/user.controller.ts',
      'server/e2e/user.e2e-spec.ts',
      'server/src/domain/user.entity.ts',
      'server/src/module/user.module.ts',
      'server/src/domain/authority.entity.ts',
      'server/src/migrations/1570200490072-SeedUsersRoles.ts',
      'server/src/module/auth.module.ts',
      'server/src/security/index.ts',
      'server/.env',
    ];
    // An existing project is read from the disk: its .yo-rc.json, with the blueprintVersion JHipster records, and its files.
    const writeExistingProject = (blueprintVersion, files) => dir => {
      writeFileSync(
        join(dir, '.yo-rc.json'),
        JSON.stringify({
          'generator-jhipster': {
            baseName: 'jhipster',
            authenticationType: 'oauth2',
            skipClient: true,
            jhipsterVersion: '9.4.0',
          },
          'generator-jhipster-nodejs': { blueprintVersion },
        }),
      );
      for (const file of files) {
        mkdirSync(dirname(join(dir, file)), { recursive: true });
        writeFileSync(join(dir, file), '');
      }
    };
    // JHipster records the blueprintVersion, and gives the former one to cleanupBlueprintFiles, without reproducibleTests.
    const regenerate = (blueprintVersion, files = oldFiles) =>
      helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .doInDir(writeExistingProject(blueprintVersion, files))
        .withOptions({ ignoreNeedlesError: true, reproducibleTests: false })
        .withJHipsterGenerators()
        .withConfiguredBlueprint();

    describe('generated with 4.0.0', () => {
      beforeAll(async function () {
        await regenerate('4.0.0');
      });

      it('should remove the files removed since', () => {
        result.assertNoFile(oldFiles);
      });

      it('should record the version of the blueprint', () => {
        result.assertNoJsonFileContent('.yo-rc.json', { 'generator-jhipster-nodejs': { blueprintVersion: '4.0.0' } });
      });

      it('should write the HTTP helpers in src/common', () => {
        result.assertFile([
          'server/src/common/header-util.ts',
          'server/src/common/request.ts',
          'server/src/common/interceptors/logging.interceptor.ts',
        ]);
      });
    });

    describe('generated with 4.2.0', () => {
      beforeAll(async function () {
        await regenerate('4.2.0');
      });

      it('should move the HTTP helpers from src/client to src/common', () => {
        result.assertNoFile([
          'server/src/client/header-util.ts',
          'server/src/client/request.ts',
          'server/src/client/interceptors/logging.interceptor.ts',
        ]);
        result.assertFile('server/src/common/header-util.ts');
      });

      it('should move the files of 4.2.0 to the feature modules', () => {
        result.assertNoFile(['server/src/module/auth.module.ts', 'server/src/security/index.ts']);
        result.assertFile(['server/src/auth/auth.module.ts', 'server/src/auth/index.ts']);
      });
    });

    describe('generated with 5.0.0-beta.1', () => {
      const removedFiles = ['server/src/common/database/abstract-auditing.entity.ts', 'server/src/auth/guards/auth.guard.spec.ts'];

      beforeAll(async function () {
        await regenerate('5.0.0-beta.1', removedFiles);
      });

      it('should remove the files removed since, which its tests do not cover', () => {
        result.assertNoFile(removedFiles);
        result.assertFile('server/src/auth/guards/guards.spec.ts');
      });
    });

    describe('generated with 4.3.0', () => {
      beforeAll(async function () {
        await regenerate('4.3.0');
      });

      it('should keep the files at the paths of 4.2.0, moved before 4.3.0', () => {
        result.assertFile([
          'server/src/client/request.ts',
          'server/src/module/auth.module.ts',
          'server/src/security/index.ts',
          'server/.env',
        ]);
      });
    });
  });

  describe('regenerated with changed entities', () => {
    const migrationsDir = 'server/src/migrations';
    // The entities of the former generation.
    const previousEntities = [
      {
        name: 'Customer',
        changelogDate: '20200101000100',
        fields: [
          { fieldName: 'original', fieldType: 'String' },
          { fieldName: 'legacy', fieldType: 'String' },
          { fieldName: 'photo', fieldType: 'ImageBlob' },
        ],
        relationships: [],
      },
      {
        name: 'Purchase',
        changelogDate: '20200101000200',
        fields: [{ fieldName: 'total', fieldType: 'Integer' }],
        relationships: [
          { relationshipName: 'customer', otherEntityName: 'customer', relationshipType: 'many-to-one', relationshipSide: 'left' },
          { relationshipName: 'seller', otherEntityName: 'customer', relationshipType: 'many-to-one', relationshipSide: 'left' },
          { relationshipName: 'gifts', otherEntityName: 'customer', relationshipType: 'many-to-many', relationshipSide: 'left' },
        ],
      },
    ];
    // The migrations of the former generation, named by the date of their changelog, and their names.
    const previousMigrations = {
      '20200101000100-AddedEntityCustomer': 'AddedEntityCustomer1577836860000',
      '20200101000200-AddedEntityPurchase': 'AddedEntityPurchase1577836920000',
      '20200101000200-AddedEntityConstraintsPurchase': 'AddedEntityConstraintsPurchase4577836920000',
    };
    // The entities of the regeneration: a field added, one changed and two removed, relationships added and removed, a new
    // entity.
    const entities = [
      {
        ...previousEntities[0],
        fields: [
          { fieldName: 'original', fieldType: 'Integer' },
          { fieldName: 'status', fieldType: 'String', fieldValidateRules: ['maxlength'], fieldValidateRulesMaxlength: 20 },
        ],
      },
      {
        ...previousEntities[1],
        relationships: [
          { relationshipName: 'customer', otherEntityName: 'customer', relationshipType: 'many-to-one', relationshipSide: 'left' },
          { relationshipName: 'products', otherEntityName: 'product', relationshipType: 'many-to-many', relationshipSide: 'left' },
          { relationshipName: 'voucher', otherEntityName: 'product', relationshipType: 'one-to-one', relationshipSide: 'left' },
        ],
      },
      { name: 'Product', changelogDate: '20200103000000', fields: [{ fieldName: 'title', fieldType: 'String' }] },
    ];
    let previousFiles;
    // The objects of the .yo-rc.json of the former generation, its changelogs.
    let previousObjects;

    /** The JSON migration of a file of src/migrations, by its file name with or without its path. */
    const migrationOf = file => result.fs.readJSON(join(result.cwd, migrationsDir, `${basename(file, '.json')}.json`));
    /** The timestamp TypeORM runs a migration at, ending its name. */
    const timestampOf = file => Number(/(\d{13})$/.exec(migrationOf(file).name)[1]);

    /** The file name of the migration of a change, of the regeneration, by its kind and its entity. */
    const updatedMigration = name => {
      const files = Object.keys(result.getSnapshot(`**/${migrationsDir}/*-${name}.json`));
      expect(files).toHaveLength(1);
      return basename(files[0], '.json');
    };

    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true }, previousEntities)
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint();
      previousFiles = Object.fromEntries(
        Object.keys(previousMigrations).map(fileName => [fileName, result.fs.read(join(result.cwd, migrationsDir, `${fileName}.json`))]),
      );
      previousObjects = result.fs.readJSON(join(result.cwd, '.yo-rc.json')).objects;
      await result
        .create(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true, entities: entities.map(entity => entity.name) })
        // The entity files replaced, like a JDL replaces them: a JSON object would be merged with the former ones.
        .withFiles(Object.fromEntries(entities.map(entity => [`.jhipster/${entity.name}.json`, JSON.stringify(entity)])))
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .run();
    });

    it('should keep the migrations of the former generation, a database may have run them', () => {
      for (const [fileName, content] of Object.entries(previousFiles)) {
        expect(result.fs.read(join(result.cwd, migrationsDir, `${fileName}.json`))).toBe(content);
      }
      expect(Object.keys(result.getSnapshot(`**/${migrationsDir}/*-AddedEntity{,Constraints}{Customer,Purchase}.json`))).toEqual([]);
    });

    it('should write the migrations of the changelogs JHipster records, at their date', () => {
      const { objects } = result.fs.readJSON(join(result.cwd, '.yo-rc.json'));
      const update = name => Object.values(objects).find(object => object.entityName === name && object.operation === 'update');
      expect(update('Customer')).toMatchObject({ addedFields: ['status'], removedFields: ['legacy', 'photo', 'photoContentType'] });
      const { changelogDate } = update('Customer');
      expect(updatedMigration('UpdatedEntityCustomer')).toBe(`${changelogDate}-UpdatedEntityCustomer`);
      expect(timestampOf(updatedMigration('UpdatedEntityCustomer'))).toBe(
        Date.parse(changelogDate.replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)$/, '$1-$2-$3T$4:$5:$6Z')) + 6 * 10 ** 12,
      );
      expect(migrationOf(updatedMigration('UpdatedEntityConstraintsPurchase')).name).toMatch(/^UpdatedEntityConstraintsPurchase\d{12}1$/);
    });

    it('should add the migrations of a new entity', () => {
      result.assertFile([join(migrationsDir, '20200103000000-AddedEntityProduct.json')]);
      expect(migrationOf('20200103000000-AddedEntityProduct')).toMatchObject({
        version: 1,
        name: 'AddedEntityProduct1578009600000',
        checksum: expect.stringMatching(/^sha256:/),
        changes: [{ createTable: expect.objectContaining({ tableName: 'product' }) }],
        rollback: [{ dropTable: { tableName: 'product' } }],
      });
    });

    it('should load the fake data of a new entity, like the ones of the former generation', () => {
      expect(migrationOf('20200103000000-FakeDataProduct')).toMatchObject({
        context: 'faker',
        changes: [{ loadData: { tableName: 'product', file: 'fake-data/20200103000000-product.json' } }],
      });
      expect(result.fs.readJSON(join(result.cwd, migrationsDir, 'fake-data/20200103000000-product.json'))).toHaveLength(30);
      expect(result.fs.read(join(result.cwd, 'server/src/orm.config.ts'))).toContain("jsonMigration('20200103000000-FakeDataProduct'),");
    });

    it('should load the fake data of the added fields into the rows of the entity, after its columns are added', () => {
      const { objects } = result.fs.readJSON(join(result.cwd, '.yo-rc.json'));
      const { changelogDate } = Object.values(objects).find(object => object.entityName === 'Customer' && object.operation === 'update');
      const fileName = `${changelogDate}-FakeDataCustomer`;
      const file = `fake-data/${changelogDate}-customer.json`;
      expect(migrationOf(fileName)).toMatchObject({
        context: 'faker',
        changes: [{ loadUpdateData: { tableName: 'customer', file, primaryKey: 'id', columns: [{ name: 'status', type: 'String' }] } }],
        rollback: [],
      });
      expect(timestampOf(fileName)).toBe(timestampOf(updatedMigration('UpdatedEntityCustomer')) + 2);
      const rows = result.fs.readJSON(join(result.cwd, migrationsDir, file));
      expect(rows).toHaveLength(30);
      expect(Object.keys(rows[0])).toEqual(['status']);
      expect(result.fs.read(join(result.cwd, 'server/src/orm.config.ts'))).toContain(`jsonMigration('${fileName}'),`);
    });

    it('should add the columns of the added fields and drop the ones of the removed fields, like the updated_entity changelog', () => {
      const { changes, rollback } = migrationOf(updatedMigration('UpdatedEntityCustomer'));
      expect(changes).toEqual([
        { addColumn: { tableName: 'customer', columns: [{ name: 'status', type: 'String', length: 20 }] } },
        { dropColumn: { tableName: 'customer', columns: [{ name: 'legacy' }, { name: 'photo' }, { name: 'photo_content_type' }] } },
      ]);
      expect(rollback).toEqual([{ dropColumn: { tableName: 'customer', columns: [{ name: 'status' }] } }]);
    });

    it('should change the join columns and the join tables of the relationships, like the updated_entity_constraints changelog', () => {
      const { changes: up } = migrationOf(updatedMigration('UpdatedEntityConstraintsPurchase'));
      expect(up).toContainEqual({ dropTable: { tableName: 'rel_purchase__gifts' } });
      expect(up).toContainEqual({ dropColumn: { tableName: 'purchase', columns: [{ name: 'sellerId' }] } });
      expect(up).toContainEqual({
        addColumn: { tableName: 'purchase', columns: [{ name: 'voucherId', type: 'Number' }], relationUniques: ['voucherId'] },
      });
      expect(up).toContainEqual({
        addForeignKeyConstraint: {
          baseTableName: 'purchase',
          baseColumnNames: 'voucherId',
          referencedTableName: 'product',
          referencedColumnNames: 'id',
        },
      });
      expect(up).toContainEqual({ createJoinTable: expect.objectContaining({ tableName: 'rel_purchase__products' }) });
      expect(JSON.stringify(up)).not.toContain('customerId');
      expect(Object.keys(result.getSnapshot(`**/${migrationsDir}/*-UpdatedEntityPurchase.json`))).toEqual([]);
    });

    it('should run the migrations of the changes after the constraints of every entity', () => {
      for (const name of ['UpdatedEntityCustomer', 'UpdatedEntityConstraintsPurchase']) {
        expect(timestampOf(updatedMigration(name))).toBeGreaterThan(7 * 10 ** 12);
      }
    });

    it('should run the migrations kept and the ones of the changes', () => {
      const ormConfig = result.fs.read(join(result.cwd, 'server/src/orm.config.ts'));
      expect(ormConfig).toContain("import { jsonMigration } from './migrations/support/json-migration.ts';");
      for (const fileName of [
        ...Object.keys(previousMigrations),
        updatedMigration('UpdatedEntityCustomer'),
        updatedMigration('UpdatedEntityConstraintsPurchase'),
        '20200103000000-AddedEntityProduct',
      ]) {
        expect(ormConfig).toContain(`jsonMigration('${fileName}'),`);
      }
    });

    it('should record the migrations of each changelog in its object', () => {
      const { objects } = result.fs.readJSON(join(result.cwd, '.yo-rc.json'));
      expect(objects._20200101000200_Purchase.nodejsMigrations).toEqual([
        '20200101000200-AddedEntityPurchase',
        '20200101000200-FakeDataPurchase',
        '20200101000200-AddedEntityConstraintsPurchase',
      ]);
      const update = Object.values(objects).find(object => object.entityName === 'Customer' && object.operation === 'update');
      expect(update.nodejsMigrations).toEqual([updatedMigration('UpdatedEntityCustomer'), `${update.changelogDate}-FakeDataCustomer`]);
    });

    it('should warn of the data the migrations of an update delete', () => {
      expect(warnings()).toContainEqual(
        expect.stringMatching(
          /The migrations of the update of the entity Customer drop the columns legacy, photo, photo_content_type of its table customer, deleting their data\./,
        ),
      );
      expect(warnings()).toContainEqual(
        expect.stringMatching(/of the entity Purchase drop .*sellerId.* and its join tables rel_purchase__gifts/),
      );
    });

    it('should warn of a change the migrations do not migrate, a field changed', () => {
      expect(
        warnings().filter(warning => warning.includes('The migrations of the entity Customer do not migrate the field original')),
      ).toHaveLength(1);
    });

    describe('regenerated again with migrations missing', () => {
      let updatedFileName;
      let productMigration;

      beforeAll(async function () {
        updatedFileName = updatedMigration('UpdatedEntityCustomer');
        productMigration = result.fs.read(join(result.cwd, migrationsDir, '20200103000000-AddedEntityProduct.json'));
        // The regeneration runs on the files of the generation, in memory: the migrations deleted from them.
        for (const fileName of [updatedFileName, '20200101000100-AddedEntityCustomer', '20200103000000-AddedEntityProduct']) {
          result.fs.delete(join(result.cwd, migrationsDir, `${fileName}.json`));
        }
        await result
          .create(SUB_GENERATOR_NAMESPACE)
          .withOptions({ ignoreNeedlesError: true })
          .withJHipsterGenerators()
          .withConfiguredBlueprint()
          .run();
      });

      it('should write again the migration of the creation of an entity no changelog followed, from the entity', () => {
        expect(result.fs.read(join(result.cwd, migrationsDir, '20200103000000-AddedEntityProduct.json'))).toBe(productMigration);
      });

      it('should not write again the migrations of an update, nor of a creation an update followed, and warn of them', () => {
        for (const fileName of [updatedFileName, '20200101000100-AddedEntityCustomer']) {
          expect(result.fs.exists(join(result.cwd, migrationsDir, `${fileName}.json`))).toBe(false);
          expect(
            warnings().filter(warning => warning.startsWith(`The migration server/src/migrations/${fileName}.json of the changelog `)),
          ).toHaveLength(1);
        }
        expect(warnings().filter(warning => warning.startsWith('The migration '))).toHaveLength(2);
      });
    });

    describe('from the configuration of the project only, without its migrations', () => {
      beforeAll(async function () {
        await helpers
          .run(SUB_GENERATOR_NAMESPACE)
          .withJHipsterConfig({ skipClient: true, entities: entities.map(entity => entity.name) })
          .withYoRcConfig('objects', previousObjects)
          .withFiles(Object.fromEntries(entities.map(entity => [`.jhipster/${entity.name}.json`, JSON.stringify(entity)])))
          .withOptions({ ignoreNeedlesError: true })
          .withJHipsterGenerators()
          .withConfiguredBlueprint();
      });

      it('should run the migrations of the former changelogs, the ones they record, without writing them', () => {
        const ormConfig = result.fs.read(join(result.cwd, 'server/src/orm.config.ts'));
        for (const fileName of Object.keys(previousMigrations)) {
          expect(ormConfig).toContain(`jsonMigration('${fileName}'),`);
        }
        expect(Object.keys(result.getSnapshot(`**/${migrationsDir}/*-AddedEntity{,Constraints}{Customer,Purchase}.json`))).toEqual([]);
        expect(Object.keys(result.getSnapshot(`**/${migrationsDir}/*-UpdatedEntityCustomer.json`))).toHaveLength(1);
      });
    });
  });

  describe('regenerated with an entity removed', () => {
    const migrationsDir = 'server/src/migrations';
    const product = { name: 'Product', changelogDate: '20200103000000', fields: [{ fieldName: 'title', fieldType: 'String' }] };
    const purchase = {
      name: 'Purchase',
      changelogDate: '20200101000200',
      fields: [{ fieldName: 'total', fieldType: 'Integer' }],
      relationships: [
        { relationshipName: 'products', otherEntityName: 'product', relationshipType: 'many-to-many', relationshipSide: 'left' },
        { relationshipName: 'voucher', otherEntityName: 'product', relationshipType: 'one-to-one', relationshipSide: 'left' },
      ],
    };
    // The regeneration without Product, nor the relationships of Purchase referencing it.
    const entities = [{ ...purchase, relationships: [] }];

    /** The file name of the migration of the regeneration, by its kind and its entity. */
    const migrationFile = name => {
      const files = Object.keys(result.getSnapshot(`**/${migrationsDir}/*-${name}.json`));
      expect(files).toHaveLength(1);
      return basename(files[0], '.json');
    };
    const migrationOf = fileName => result.fs.readJSON(join(result.cwd, migrationsDir, `${fileName}.json`));
    const timestampOf = fileName => Number(/(\d{13})$/.exec(migrationOf(fileName).name)[1]);

    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true }, [purchase, product])
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint();
      // The entity removed from the project: its entity file and its name in the .yo-rc.json, which the regeneration reads.
      result.fs.delete(join(result.cwd, '.jhipster/Product.json'));
      const yoRc = result.fs.readJSON(join(result.cwd, '.yo-rc.json'));
      result.fs.writeJSON(join(result.cwd, '.yo-rc.json'), {
        ...yoRc,
        'generator-jhipster': { ...yoRc['generator-jhipster'], entities: entities.map(entity => entity.name) },
      });
      await result
        .create(SUB_GENERATOR_NAMESPACE)
        .withFiles(Object.fromEntries(entities.map(entity => [`.jhipster/${entity.name}.json`, JSON.stringify(entity)])))
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .run();
    });

    it('should drop the table of the removed entity, like the dropTable of Liquibase', () => {
      expect(migrationOf(migrationFile('RemovedEntityProduct'))).toMatchObject({
        changes: [{ dropTable: { tableName: 'product' } }],
        rollback: [],
      });
    });

    it('should drop the join columns and the join tables referencing it first, in the update of the entities that had them', () => {
      const file = migrationFile('UpdatedEntityConstraintsPurchase');
      expect(migrationOf(file)).toMatchObject({
        changes: [
          { dropTable: { tableName: 'rel_purchase__products' } },
          { dropColumn: { tableName: 'purchase', columns: [{ name: 'voucherId' }] } },
        ],
        // Nothing to undo: the join columns and the join tables dropped are not restored.
        rollback: [],
      });
      expect(timestampOf(migrationFile('RemovedEntityProduct'))).toBeGreaterThan(timestampOf(file));
    });

    it('should warn that the migration of the removal deletes the data of the entity', () => {
      expect(warnings()).toContain('The migration of the removal of the entity Product drops its table product, deleting their data.');
    });

    it('should keep running the migrations of the removed entity, which created its table, and the one dropping it', () => {
      const ormConfig = result.fs.read(join(result.cwd, 'server/src/orm.config.ts'));
      expect(ormConfig).toContain("jsonMigration('20200103000000-AddedEntityProduct'),");
      expect(ormConfig).toContain(`jsonMigration('${migrationFile('RemovedEntityProduct')}'),`);
    });

    describe('regenerated with the entity created again', () => {
      // Created again, with a new entity and a relationship of Purchase referencing it, the update of Purchase recorded first.
      const review = {
        name: 'Review',
        // A date before the removal of Product, its table run before the one of Product.
        changelogDate: '20200101000300',
        fields: [{ fieldName: 'stars', fieldType: 'Integer' }],
        relationships: [
          { relationshipName: 'product', otherEntityName: 'product', relationshipType: 'many-to-one', relationshipSide: 'left' },
        ],
      };
      const recreatedEntities = [
        { ...purchase, relationships: [purchase.relationships[1]] },
        { ...product, changelogDate: undefined },
        review,
      ];

      /** The migrations the application registers, the ones kept included, in the order TypeORM runs them, by their timestamp. */
      const runOrder = () =>
        [...result.fs.read(join(result.cwd, 'server/src/orm.config.ts')).matchAll(/jsonMigration\('([^']+)'\)/g)]
          .map(([, fileName]) => fileName)
          .sort((a, b) => timestampOf(a) - timestampOf(b));
      /** The last migration of a kind and an entity, by the date of its changelog. */
      const lastMigrationFile = name =>
        runOrder()
          .filter(file => file.endsWith(`-${name}`))
          .sort()
          .at(-1);

      beforeAll(async function () {
        const yoRc = result.fs.readJSON(join(result.cwd, '.yo-rc.json'));
        result.fs.writeJSON(join(result.cwd, '.yo-rc.json'), {
          ...yoRc,
          'generator-jhipster': { ...yoRc['generator-jhipster'], entities: recreatedEntities.map(entity => entity.name) },
        });
        await result
          .create(SUB_GENERATOR_NAMESPACE)
          .withFiles(Object.fromEntries(recreatedEntities.map(entity => [`.jhipster/${entity.name}.json`, JSON.stringify(entity)])))
          .withOptions({ ignoreNeedlesError: true })
          .withJHipsterGenerators()
          .withConfiguredBlueprint()
          .run();
      });

      it('should create its table again after the migration dropping it', () => {
        const recreated = lastMigrationFile('AddedEntityProduct');
        expect(recreated).not.toBe('20200103000000-AddedEntityProduct');
        expect(migrationOf(recreated)).toMatchObject({ changes: [{ createTable: expect.objectContaining({ tableName: 'product' }) }] });
        const order = runOrder();
        expect(order.indexOf(recreated)).toBeGreaterThan(order.indexOf(lastMigrationFile('RemovedEntityProduct')));
      });

      it('should run the foreign keys referencing it after its table, the ones of a new entity and of an update', () => {
        const order = runOrder();
        const recreated = order.indexOf(lastMigrationFile('AddedEntityProduct'));
        const reviewConstraints = lastMigrationFile('AddedEntityConstraintsReview');
        const purchaseConstraints = lastMigrationFile('UpdatedEntityConstraintsPurchase');
        expect(migrationOf(reviewConstraints)).toMatchObject({
          changes: [{ addForeignKeyConstraint: { baseTableName: 'review', referencedTableName: 'product' } }],
        });
        expect(migrationOf(purchaseConstraints).changes).toContainEqual({
          addForeignKeyConstraint: expect.objectContaining({ baseTableName: 'purchase', referencedTableName: 'product' }),
        });
        expect(order.indexOf(reviewConstraints)).toBeGreaterThan(recreated);
        expect(order.indexOf(purchaseConstraints)).toBeGreaterThan(recreated);
        // The table of the new entity keeps the timing of a creation, at its date.
        expect(order.indexOf(lastMigrationFile('AddedEntityReview'))).toBeLessThan(recreated);
      });
    });
  });

  describe('with skipFakeData', () => {
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true, skipFakeData: true }, [
          { name: 'Customer', changelogDate: '20200101000100', fields: [{ fieldName: 'name', fieldType: 'String' }] },
        ])
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint();
    });

    it('should write no fake data of the entities', () => {
      result.assertFile('server/src/migrations/20200101000100-AddedEntityCustomer.json');
      result.assertNoFile([
        'server/src/migrations/20200101000100-FakeDataCustomer.json',
        'server/src/migrations/fake-data/20200101000100-customer.json',
      ]);
    });
  });

  describe('with entities on the disk without changelogs', () => {
    const migrationsDir = 'server/src/migrations';
    const customer = { name: 'Customer', changelogDate: '20200101000100', fields: [{ fieldName: 'name', fieldType: 'String' }] };
    const order = {
      name: 'Order',
      changelogDate: '20200101000200',
      fields: [{ fieldName: 'total', fieldType: 'Integer' }],
      relationships: [
        { relationshipName: 'customer', otherEntityName: 'customer', relationshipType: 'many-to-one', relationshipSide: 'left' },
      ],
    };
    beforeAll(async function () {
      await helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true }, [customer, order])
        // The entity files on the disk, like a project generated before JHipster recorded its changelogs.
        .commitFiles()
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint();
    });

    it('should write the migrations of the creation of the entities, their last changelog, and record them', () => {
      result.assertFile([
        join(migrationsDir, '20200101000100-AddedEntityCustomer.json'),
        join(migrationsDir, '20200101000200-AddedEntityOrder.json'),
        join(migrationsDir, '20200101000200-AddedEntityConstraintsOrder.json'),
      ]);
      const { objects } = result.fs.readJSON(join(result.cwd, '.yo-rc.json'));
      expect(objects._20200101000200_Order.nodejsMigrations).toEqual([
        '20200101000200-AddedEntityOrder',
        '20200101000200-FakeDataOrder',
        '20200101000200-AddedEntityConstraintsOrder',
      ]);
    });

    it('should write the fake data of the entities, a migration of the faker context and its rows, loaded with the dev profile', () => {
      const migration = result.fs.readJSON(join(result.cwd, migrationsDir, '20200101000200-FakeDataOrder.json'));
      expect(migration).toMatchObject({
        context: 'faker',
        changes: [
          {
            loadData: {
              tableName: 'order',
              file: 'fake-data/20200101000200-order.json',
              columns: [{ name: 'total', type: 'integer' }],
            },
          },
        ],
      });
      const rows = result.fs.readJSON(join(result.cwd, migrationsDir, 'fake-data/20200101000200-order.json'));
      expect(rows).toHaveLength(30);
      expect(rows[0]).toEqual({ total: expect.any(Number) });
      expect(result.fs.read(join(result.cwd, 'server/src/orm.config.ts'))).toContain("jsonMigration('20200101000200-FakeDataOrder'),");
      expect(result.fs.read(join(result.cwd, 'server/src/config/application-dev.yml'))).toContain('  contexts: faker');
      expect(result.fs.read(join(result.cwd, 'server/src/config/application-prod.yml'))).not.toContain('contexts:');
      expect(result.fs.read(join(result.cwd, 'server/src/config/application-test.yml'))).not.toContain('contexts:');
    });

    it('should write the imports of orm.config.ts sorted by path, like the eslint transform of JHipster', () => {
      const ormConfig = result.fs.read(join(result.cwd, 'server/src/orm.config.ts'));
      const paths = [...ormConfig.matchAll(/^import .+ from '(\.\/[^']+)';$/gm)].map(([, path]) => path);
      expect(paths).toEqual(paths.toSorted(compareModulePaths));
      expect(paths).toContain('./migrations/support/json-migration.ts');
      // The entities are the ones of their modules (autoLoadEntities).
      expect(paths).not.toContain('./entities/order/order.entity.ts');
    });

    describe('regenerated without a change', () => {
      // A migration changed by the developer, which the regeneration keeps.
      const edited = '{ "edited": true }\n';
      let customerMigration;

      beforeAll(async function () {
        // The regeneration runs on the files of the generation, in memory: a migration edited, one deleted.
        result.fs.write(join(result.cwd, migrationsDir, '20200101000200-AddedEntityConstraintsOrder.json'), edited);
        customerMigration = result.fs.read(join(result.cwd, migrationsDir, '20200101000100-AddedEntityCustomer.json'));
        result.fs.delete(join(result.cwd, migrationsDir, '20200101000100-AddedEntityCustomer.json'));
        await result
          .create(SUB_GENERATOR_NAMESPACE)
          .withOptions({ ignoreNeedlesError: true })
          .withJHipsterGenerators()
          .withConfiguredBlueprint()
          .run();
      });

      it('should not write the migrations of the changelogs again, which record them, and register them', () => {
        expect(result.fs.read(join(result.cwd, migrationsDir, '20200101000200-AddedEntityConstraintsOrder.json'))).toBe(edited);
        const ormConfig = result.fs.read(join(result.cwd, 'server/src/orm.config.ts'));
        expect(ormConfig).toContain("jsonMigration('20200101000200-AddedEntityConstraintsOrder'),");
        expect(ormConfig).toContain("jsonMigration('20200101000100-AddedEntityCustomer'),");
      });

      it('should write again a missing migration of the creation of an entity no changelog followed', () => {
        expect(result.fs.read(join(result.cwd, migrationsDir, '20200101000100-AddedEntityCustomer.json'))).toBe(customerMigration);
        expect(warnings().filter(warning => warning.startsWith('The migration '))).toEqual([]);
      });
    });

    describe('regenerated over the migrations a former version of the blueprint wrote as TypeScript', () => {
      const typescriptMigration = className =>
        `export class ${className} implements MigrationInterface {\n  async up(): Promise<void> {}\n  async down(): Promise<void> {}\n}\n`;

      beforeAll(async function () {
        // The migrations of the project as TypeScript, not as JSON: the one of an entity created again has a class of its own.
        result.fs.delete(join(result.cwd, migrationsDir, '20200101000100-AddedEntityCustomer.json'));
        result.fs.write(join(result.cwd, migrationsDir, '20200101000100-AddedEntityCustomer.ts'), '// Edited.\n');
        result.fs.delete(join(result.cwd, migrationsDir, '20200101000200-AddedEntityOrder.json'));
        result.fs.write(
          join(result.cwd, migrationsDir, '20200101000200-AddedEntityOrder.ts'),
          typescriptMigration('AddedEntityOrder7577836920000'),
        );
        await result
          .create(SUB_GENERATOR_NAMESPACE)
          .withOptions({ ignoreNeedlesError: true })
          .withJHipsterGenerators()
          .withConfiguredBlueprint()
          .run();
      });

      it('should keep them as they are, not written as JSON, a database may have run them', () => {
        result.assertNoFile([
          join(migrationsDir, '20200101000100-AddedEntityCustomer.json'),
          join(migrationsDir, '20200101000200-AddedEntityOrder.json'),
        ]);
        expect(result.fs.read(join(result.cwd, migrationsDir, '20200101000100-AddedEntityCustomer.ts'))).toBe('// Edited.\n');
        expect(warnings().filter(warning => warning.startsWith('The migration '))).toEqual([]);
      });

      it('should register them by the class their file exports, else the one of the name of their file, with the JSON ones', () => {
        const ormConfig = result.fs.read(join(result.cwd, 'server/src/orm.config.ts'));
        expect(ormConfig).toContain(
          "import { AddedEntityCustomer1577836860000 } from './migrations/20200101000100-AddedEntityCustomer.ts';",
        );
        expect(ormConfig).toContain("import { AddedEntityOrder7577836920000 } from './migrations/20200101000200-AddedEntityOrder.ts';");
        expect(ormConfig).toMatch(/^\s*AddedEntityCustomer1577836860000,$/m);
        expect(ormConfig).toMatch(/^\s*AddedEntityOrder7577836920000,$/m);
        expect(ormConfig).not.toContain("jsonMigration('20200101000100-AddedEntityCustomer')");
        expect(ormConfig).not.toContain("jsonMigration('20200101000200-AddedEntityOrder')");
        expect(ormConfig).toContain("jsonMigration('20200101000200-AddedEntityConstraintsOrder'),");
      });
    });
  });

  describe('with fields read only in the REST API', () => {
    const stamped = fields => ({ name: 'Stamped', changelogDate: '20200101000100', fields });
    const run = fields =>
      helpers
        .run(SUB_GENERATOR_NAMESPACE)
        .withJHipsterConfig({ skipClient: true }, [stamped(fields)])
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .withBlueprintConfig({});

    describe('an entity with readonly fields', () => {
      beforeAll(async function () {
        await run([
          { fieldName: 'title', fieldType: 'String', fieldValidateRules: ['required'] },
          { fieldName: 'stampedAt', fieldType: 'Instant', options: { readonly: true } },
          { fieldName: 'photo', fieldType: 'byte[]', fieldTypeBlobContent: 'image', options: { readonly: true } },
          {
            fieldName: 'level',
            fieldType: 'Integer',
            fieldValidateRules: ['max'],
            fieldValidateRulesMax: '10',
            options: { readonly: true },
          },
        ]);
      });

      it('should leave them out of the bodies its routes read, the content type of a blob with its blob', () => {
        const controller = 'server/src/entities/stamped/stamped.controller.ts';
        result.assertFileContent(
          controller,
          /const READ_ONLY_FIELDS: readonly string\[\] = \[\s*'stampedAt',\s*'photo',\s*'photoContentType',\s*'level',?\s*\];/,
        );
        result.assertFileContent(controller, /async post\(@JsonBody\(\{ readOnly: READ_ONLY_FIELDS \}\)/);
        result.assertFileContent(controller, /async patchId\([^)]*\) id: number,\s*@JsonBody\(\{ readOnly: READ_ONLY_FIELDS \}\)/);
        result.assertNoFileContent(controller, '@JsonBody()');
      });

      it('should keep their stored values in a PUT, which clears the other fields it does not give', () => {
        const controller = 'server/src/entities/stamped/stamped.controller.ts';
        result.assertFileContent(controller, 'const existing = await this.validateIdForUpdate(id, stampedDTO);');
        result.assertFileContent(controller, 'title: stampedDTO.title ?? null,');
        result.assertFileContent(controller, 'stampedAt: existing.stampedAt,');
        result.assertFileContent(controller, 'photoContentType: existing.photoContentType,');
        result.assertNoFileContent(controller, 'stampedAt: stampedDTO.stampedAt ?? null');
      });

      it('should not validate their stored values in a PATCH, which cannot correct them', () => {
        result.assertFileContent('server/src/entities/stamped/stamped.controller.ts', '!READ_ONLY_FIELDS.includes(property)');
        result.assertFileContent('server/e2e/stamped.e2e-spec.ts', 'of a record whose level, read only, is over its max');
      });

      it('should document them as read only, and test them without sending them in the other tests', () => {
        result.assertFileContent(
          'server/src/entities/stamped/dto/stamped.dto.ts',
          /description: ["']stampedAt field["'], required: false, readOnly: true/,
        );
        result.assertNoFileContent('server/src/entities/stamped/dto/stamped.dto.ts', /description: ["']title field["'][^\n]*readOnly/);
        const databaseTest = result.fs.read(join(result.cwd, 'server/e2e/stamped.database.e2e-spec.ts'));
        expect(databaseTest).toContain('should ignore the fields read only a create gives');
        expect(databaseTest).toContain(
          'should keep the fields read only the application stored when a PUT or a PATCH gives or clears them',
        );
        expect(databaseTest).toMatch(/const createdValues: Record<string, any> = \{\s*title: [^\n]*\n\s*\};/);
        result.assertFileContent('server/e2e/stamped.e2e-spec.ts', 'ignores the fields read only, an invalid value too');
      });
    });

    describe('an entity without readonly fields', () => {
      beforeAll(async function () {
        await run([{ fieldName: 'title', fieldType: 'String' }]);
      });

      it('should read the whole body, as before', () => {
        const controller = 'server/src/entities/stamped/stamped.controller.ts';
        result.assertNoFileContent(controller, 'READ_ONLY_FIELDS');
        result.assertFileContent(controller, 'async post(@JsonBody() stampedDTO: StampedDTO)');
        result.assertFileContent(
          controller,
          /async putId\([^)]*\) id: number, @JsonBody\(\) stampedDTO: StampedDTO\): Promise<StampedDTO>\s*\{\s*await this\.validateIdForUpdate/,
        );
        result.assertNoFileContent('server/e2e/stamped.database.e2e-spec.ts', 'read only');
      });
    });

    it('should refuse a required readonly field, which the create cannot fill', async () => {
      await expect(
        run([{ fieldName: 'code', fieldType: 'String', fieldValidateRules: ['required'], options: { readonly: true } }]),
      ).rejects.toThrow("The create can't fill the readonly field code of Stamped, so it can't be required");
    });
  });
});
