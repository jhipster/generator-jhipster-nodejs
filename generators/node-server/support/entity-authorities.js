// @ts-check
/**
 * The roles of the entities, the ones of the REST resources of the JHipster reference application: the roles of
 * entityAuthority (@EntityAuthority of the JDL, ROLE_ADMIN for an admin entity, like the built-in User and Authority) write
 * and read, the roles of entityReadAuthority (@EntityReadAuthority) only read. Without them, any authenticated user.
 */
import { getEntityAuthorities } from 'generator-jhipster/generators/base-application/support';

/** The roles of the authorities of JHipster: each one once, without the spaces around it. */
const rolesOf = authorities => [...new Set(authorities.map(role => role.trim()).filter(Boolean))];

/** The TypeScript of the roles of a @Roles decorator, the items of its list, undefined without roles. */
const rolesLiteral = roles => (roles.length > 0 ? roles.map(role => `'${role}'`).join(', ') : undefined);

/**
 * The roles of the endpoints of an entity, the authorities JHipster gives its REST resource, undefined for any authenticated
 * user: the ones of the writes, the ones of the reads, and, for the tests, the ones that only read and whether the writing
 * ones read too.
 * @param {any} entity
 */
export const entityRoles = entity => {
  const { authorities, readAuthorities } = getEntityAuthorities(entity);
  const writeRoles = rolesOf(authorities);
  const readRoles = rolesOf(readAuthorities);
  return {
    nodejsWriteRoles: rolesLiteral(writeRoles),
    nodejsReadRoles: rolesLiteral(readRoles),
    nodejsReadOnlyRoles: rolesLiteral(readRoles.filter(role => !writeRoles.includes(role))),
    nodejsWriteRolesRead: readRoles.length === 0 || writeRoles.every(role => readRoles.includes(role)),
  };
};

/** The role of a request without user, which an entity open to the authenticated users only does not answer. */
const ANONYMOUS_ROLE = 'ROLE_ANONYMOUS';

/**
 * Who reads an entity but cannot read an entity related to it, to tell it: the roles, or any authenticated user when the
 * entity asks for none. Undefined when every reader reads both. The default role of JHipster is the one of every user: a
 * related entity declaring none is closed to the anonymous ones only.
 */
export const readersWithoutRelatedEntity = (entity, otherEntity) => {
  const readRoles = rolesOf(getEntityAuthorities(entity).readAuthorities);
  const otherReadRoles = rolesOf(getEntityAuthorities(otherEntity).readAuthorities);
  const withoutRole = readRoles.filter(role => !otherReadRoles.includes(role));
  if (otherReadRoles.length === 0 || (otherEntity.entityAuthorityFromDefault && !otherEntity.entityReadAuthority)) {
    return withoutRole.find(role => role === ANONYMOUS_ROLE);
  }
  if (readRoles.length === 0) return 'any authenticated user';
  return withoutRole.length > 0 ? withoutRole.join(', ') : undefined;
};

/**
 * The mutations of a relationship, by the readers of its entity: the properties of the related record it shows, its id and
 * its display field (the other entity field); the readers who cannot read the related entity; and whether the responses
 * then give the related record by the properties shown only, to everyone. They do when the entity declares who only reads
 * it (@EntityReadAuthority), as it is then made to be read by them. The built-in User and Authority are left as they are.
 */
export const relatedEntityReaders = (entity, { otherEntity, otherEntityField }) => {
  const nodejsShownProperties = [...new Set([otherEntity.primaryKey?.name, otherEntityField].filter(Boolean))];
  if (otherEntity.builtInUser || otherEntity.builtInAuthority || otherEntity.embedded) return { nodejsShownProperties };
  const readers = readersWithoutRelatedEntity(entity, otherEntity);
  return {
    nodejsShownProperties,
    nodejsReadersWithoutRelated: readers,
    nodejsRelatedRestricted: Boolean(readers) && entity.entityReadAuthority !== undefined,
  };
};
