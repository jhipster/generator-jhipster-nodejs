// @ts-check
/**
 * The roles of the entities, the ones of the REST resources of the JHipster reference application: the roles of
 * entityAuthority (@EntityAuthority of the JDL, ROLE_ADMIN for an admin entity, like the built-in User and Authority) write
 * and read, the roles of entityReadAuthority (@EntityReadAuthority) only read. Without them, any authenticated user.
 */

/** The roles of a comma separated authority of JHipster, none for an empty one. */
const rolesOf = authority =>
  String(authority ?? '')
    .split(',')
    .map(role => role.trim())
    .filter(Boolean);

/** The TypeScript of the roles of a @Roles decorator, the items of its list, undefined without roles. */
const rolesLiteral = roles => (roles.length > 0 ? roles.map(role => `'${role}'`).join(', ') : undefined);

/**
 * The roles writing and reading an entity, by the rules of JHipster:
 * - the writing ones are the ones of entityAuthority, which a JHipster defaulting it gives every entity;
 * - an empty entityReadAuthority asks no role of the reads, an authenticated user only;
 * - the writing ones read too, unless they are the default of JHipster (entityAuthorityFromDefault) and the entity declares
 *   the ones reading it, which then are the only ones.
 * @param {{ entityAuthority?: string, entityAuthorityFromDefault?: boolean, entityReadAuthority?: string }} entity
 * @returns {{ writeRoles: string[], readRoles: string[] }}
 */
export const entityRoles = ({ entityAuthority, entityAuthorityFromDefault, entityReadAuthority }) => {
  const writeRoles = rolesOf(entityAuthority);
  const readingRoles = rolesOf(entityReadAuthority);
  const writeRolesReading = entityAuthorityFromDefault && readingRoles.length > 0 ? [] : writeRoles;
  const readRoles = entityReadAuthority === '' ? [] : [...new Set([...writeRolesReading, ...readingRoles])];
  return { writeRoles, readRoles };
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
