/**
 * The types of the Node.js blueprint for a blueprint composing it, like a desktop app embedding its server:
 *
 * @example
 * import type { NodejsApplication, NodejsSource } from 'generator-jhipster-nodejs/generators/types.js';
 */

/** The source API the server adds at the preparing priority, to change its files from another generator. */
export type NodejsSource = {
  /** A migration of TypeORM registered in src/orm.config.ts: the class className of src/migrations/<fileName>.ts. */
  addMigrationToNodeConfig(migration: { className: string; fileName: string }): void;
  /** A JSON migration of src/migrations (a changelog of an entity), run by src/migrations/support/json-migration.ts. */
  addJsonMigrationToNodeConfig(migration: { fileName: string }): void;
  /** A module imported by the application module: moduleClass of src/<modulePath>, like entities/foo/foo.module.ts. */
  addModuleToAppModule(module: { moduleClass: string; modulePath: string }): void;
  /**
   * Code of src/main.ts run once the server listens, with `app` (the application) and `listeningPort` (its port) in scope,
   * and the import it needs.
   */
  addMainListeningCode(code: { importStatement: string; code: string }): void;
  /**
   * Properties merged into the configuration of a profile (src/config/application-<profile>.yml), of every profile
   * (src/config/application.yml) without one. The comment is written before the first of them that is new: a top-level property, or the properties added to one the file has.
   */
  addNodeConfig(properties: { profile?: string; config: Record<string, unknown>; comment?: string }): void;
};

/** The properties of the application the Node.js blueprint prepares. */
export type NodejsApplication = {
  /** The folder of the server, from the root of the application: server/. */
  nodeServerRootDir: string;
  /** The versions of the dependencies of the server by their names, which a blueprint can change before the writing. */
  nodeServerDependencies: Record<string, string>;
  /** Whether the server sends mails (src/mail/): by default with the user management, the account mails. */
  nodejsMail: boolean;
  /**
   * Whether the routes that log in or take a password or a key are limited by client address (src/auth/rate-limit.ts): by
   * default when the application has one of them, false for no limit, like a blueprint composing this one limiting them its way.
   */
  nodejsRateLimit: boolean;
  /** Whether the first migration seeds the user `user`, with the administrator: true by default. */
  nodejsSeedUser: boolean;
  /**
   * The only profile the seeded administrator has its known password and is activated with, like `test`: without it,
   * with every profile.
   */
  nodejsSeedAdminProfile?: string;
  /** The folder of the docker compose files, from the root of the application: docker/. */
  dockerServicesDir: string;
};
