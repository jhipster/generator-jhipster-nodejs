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
 * The roles writing and reading an entity, the authorities JHipster gives its REST resource (getEntityAuthorities), each
 * one once and without the spaces around it.
 * @param {{ entityAuthority?: string, entityAuthorityFromDefault?: boolean, entityReadAuthority?: string }} entity
 * @returns {{ writeRoles: string[], readRoles: string[] }}
 */
export const entityRoles = entity => {
  const { authorities, readAuthorities } = getEntityAuthorities(/** @type {any} */ (entity));
  return { writeRoles: rolesOf(authorities), readRoles: rolesOf(readAuthorities) };
};

/**
 * The mutations of an entity (entityDefaults), delayed until the entity is prepared: an entity without roles is left
 * without them (the undefined marker), a property JHipster does not set being waited for.
 */
export const mutateEntityAuthorities = {
  __override__: false,
  // The roles of the creations, the updates and the deletions.
  nodejsWriteRoles: (entity, { delayMarker, undefinedMarker }) =>
    delayMarker ?? rolesLiteral(entityRoles(entity).writeRoles) ?? undefinedMarker,
  // The roles of the reads.
  nodejsReadRoles: (entity, { delayMarker, undefinedMarker }) =>
    delayMarker ?? rolesLiteral(entityRoles(entity).readRoles) ?? undefinedMarker,
  // The roles that only read, which the tests check refused on the writes.
  nodejsReadOnlyRoles: (entity, { delayMarker, undefinedMarker }) => {
    if (delayMarker) return delayMarker;
    const { writeRoles, readRoles } = entityRoles(entity);
    return rolesLiteral(readRoles.filter(role => !writeRoles.includes(role))) ?? undefinedMarker;
  },
  // Whether the roles writing the entity read it too, which the tests check.
  nodejsWriteRolesRead: (entity, { delayMarker }) => {
    if (delayMarker) return delayMarker;
    const { writeRoles, readRoles } = entityRoles(entity);
    return readRoles.length === 0 || writeRoles.every(role => readRoles.includes(role));
  },
};
