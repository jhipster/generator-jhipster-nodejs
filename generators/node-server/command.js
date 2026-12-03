import chalk from 'chalk';
import { asCommand } from 'generator-jhipster';
import { command as commonCommand } from 'generator-jhipster/generators/common';
import { command as javaSimpleApplicationCommand } from 'generator-jhipster/generators/java-simple-application';
import { command as serverCommand } from 'generator-jhipster/generators/server';
import { command as springBootCommand } from 'generator-jhipster/generators/spring-boot';

const { applicationType } = commonCommand.configs;

/**
 * The JDL definition of an option of JHipster's commands. The server command of the blueprint replaces the one of
 * JHipster, which imports spring-boot: the JDL of the blueprint cli only knows the options of its own commands.
 * Without a jdl definition (generator-jhipster 9.4.0, whose JDL knows every option), nothing is added.
 */
const jdlOf = config => (config?.jdl ? { jdl: config.jdl } : {});

/**
 * The options of the Java server of JHipster the NodeJS server uses, for the JDL only (no cli option, no prompt). The
 * other ones (searchEngine, messageBroker, buildTool, ...) are unknown options of the JDL of the blueprint.
 */
const jdlOptions = Object.fromEntries(
  Object.entries({
    databaseType: serverCommand.configs.databaseType,
    devDatabaseType: serverCommand.configs.devDatabaseType,
    serviceDiscoveryType: springBootCommand.configs.serviceDiscoveryType,
    syncUserWithIdp: springBootCommand.configs.syncUserWithIdp,
    packageName: javaSimpleApplicationCommand.configs.packageName,
  })
    .filter(([, config]) => config?.jdl)
    .map(([name, { description, jdl, choices, scope }]) => [name, { description, jdl, choices, scope }]),
);
if (jdlOptions.devDatabaseType) {
  // SQLite, the embedded development database of the NodeJS server, on disk or in memory, instead of the H2 databases of
  // JHipster Spring Boot.
  jdlOptions.devDatabaseType.choices = [
    ...jdlOptions.devDatabaseType.choices.filter(choice => !choice.startsWith('h2')),
    'sqlite',
    'sqliteMemory',
  ];
}

export default asCommand({
  configs: {
    ...jdlOptions,
    // Without the Docker files, for an application whose server is not deployed by itself, like a desktop app embedding
    // it: set in the configuration of the blueprint (.yo-rc.json), by a blueprint composing this one, no cli option.
    skipDocker: {
      description: 'Do not generate the Docker files: the Dockerfile, the docker compose files and their scripts',
      default: false,
      scope: 'blueprint',
    },
    // The secret shared with JHipster's Spring Boot applications, given by the JDL or, like for them, by the hidden
    // --jwt-secret-key option (the one of the samples of a gateway and its microservices).
    jwtSecretKey: springBootCommand.configs.jwtSecretKey,
    applicationType,
    serverPort: {
      ...jdlOf(commonCommand.configs.serverPort),
      prompt: {
        when: answers => answers.applicationType === 'gateway' || answers.applicationType === 'microservice',
        type: 'input',
        validate: input => (/^([0-9]*)$/.test(input) ? true : 'This is not a valid port number.'),
        message:
          'As you are running in a microservice architecture, on which port would like your server to run? It should be unique to avoid port conflicts.',
        default: answers => (answers.applicationType === 'gateway' ? '8080' : '8081'),
      },
      scope: 'storage',
    },
    authenticationType: {
      ...jdlOf(commonCommand.configs.authenticationType),
      cli: {
        type: String,
      },
      prompt: {
        type: 'list',
        message: `Which ${chalk.yellow('*type*')} of authentication would you like to use?`,
      },
      choices: [
        { value: 'jwt', name: 'JWT authentication (stateless, with a token)' },
        { value: 'oauth2', name: 'OAuth 2.0 / OIDC Authentication (stateful, works with Okta)' },
      ],
      scope: 'storage',
    },
    prodDatabaseType: {
      ...jdlOf(serverCommand.configs.prodDatabaseType),
      cli: {
        type: String,
      },
      prompt: {
        type: 'list',
        message: `Which ${chalk.yellow('*production*')} database would you like to use?`,
      },
      choices: [
        { value: 'postgresql', name: 'PostgreSQL' },
        { value: 'mysql', name: 'MySQL' },
        { value: 'mariadb', name: 'MariaDB' },
        { value: 'oracle', name: 'Oracle (Please follow our documentation to use the Oracle proprietary driver)' },
        { value: 'mssql', name: 'Microsoft SQL Server' },
        { value: 'sqlite', name: 'SQLite (a file of the server, no database server)' },
        { value: 'mongodb', name: 'MongoDB' },
      ],
      scope: 'storage',
    },
  },
  // The options of the docker generator of JHipster, which the server composes: oauth2AppSchemes, the URL schemes of the
  // apps signing in at the OAuth2 provider, redirect URIs of the client of its Keycloak realm.
  import: ['docker'],
});
