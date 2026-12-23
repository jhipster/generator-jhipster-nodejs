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
