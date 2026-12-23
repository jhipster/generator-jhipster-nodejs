import { describe, expect, it } from 'expect-node';

import { entityRoles, readersWithoutRelatedEntity, relatedEntityReaders } from './entity-authorities.js';

describe('entityRoles', () => {
  it('should leave an entity without authorities to any authenticated user', () => {
    expect(entityRoles({})).toMatchObject({ nodejsWriteRoles: undefined, nodejsReadRoles: undefined, nodejsReadOnlyRoles: undefined });
  });

  it('should give the roles of entityAuthority to the writes and to the reads, like the JHipster reference application', () => {
    expect(entityRoles({ entityAuthority: 'ROLE_ADMIN, ROLE_MANAGER' })).toMatchObject({
      nodejsWriteRoles: "'ROLE_ADMIN', 'ROLE_MANAGER'",
      nodejsReadRoles: "'ROLE_ADMIN', 'ROLE_MANAGER'",
      nodejsReadOnlyRoles: undefined,
    });
  });

  it('should give the roles of entityReadAuthority to the reads only', () => {
    expect(entityRoles({ entityAuthority: 'ROLE_ADMIN', entityReadAuthority: 'ROLE_USER,ROLE_ADMIN' })).toMatchObject({
      nodejsWriteRoles: "'ROLE_ADMIN'",
      nodejsReadRoles: "'ROLE_ADMIN', 'ROLE_USER'",
      nodejsReadOnlyRoles: "'ROLE_USER'",
    });
    expect(entityRoles({ entityReadAuthority: 'ROLE_USER' })).toMatchObject({
      nodejsWriteRoles: undefined,
      nodejsReadRoles: "'ROLE_USER'",
    });
  });

  it('should ask no role of the reads of an entity with an empty entityReadAuthority, its writes keeping theirs', () => {
    expect(entityRoles({ entityAuthority: 'ROLE_ADMIN', entityReadAuthority: '' })).toMatchObject({
      nodejsWriteRoles: "'ROLE_ADMIN'",
      nodejsReadRoles: undefined,
      nodejsReadOnlyRoles: undefined,
    });
  });

  it('should ask no role of an entity with an empty entityAuthority', () => {
    expect(entityRoles({ entityAuthority: '' })).toMatchObject({
      nodejsWriteRoles: undefined,
      nodejsReadRoles: undefined,
      nodejsReadOnlyRoles: undefined,
    });
  });

  it('should keep the reads to the roles the entity declares for them, when its writing ones are the default of JHipster', () => {
    const entity = { entityAuthority: 'ROLE_USER', entityAuthorityFromDefault: true, entityReadAuthority: 'ROLE_READER' };
    expect(entityRoles(entity)).toMatchObject({
      nodejsWriteRoles: "'ROLE_USER'",
      nodejsReadRoles: "'ROLE_READER'",
      nodejsReadOnlyRoles: "'ROLE_READER'",
    });
    // The default writing roles read an entity that declares no reading ones.
    expect(entityRoles({ entityAuthority: 'ROLE_USER', entityAuthorityFromDefault: true })).toMatchObject({
      nodejsReadRoles: "'ROLE_USER'",
    });
  });
});

describe('readersWithoutRelatedEntity', () => {
  const byDefault = { entityAuthority: 'ROLE_USER', entityAuthorityFromDefault: true };
  const adminOnly = { entityAuthority: 'ROLE_ADMIN' };

  it('should tell the roles that cannot read the related entity, the default one too', () => {
    expect(readersWithoutRelatedEntity(byDefault, adminOnly)).toBe('ROLE_USER');
    expect(readersWithoutRelatedEntity({ ...adminOnly, entityReadAuthority: 'ROLE_USER, ROLE_NURSE' }, adminOnly)).toBe(
      'ROLE_USER, ROLE_NURSE',
    );
  });

  it('should tell any authenticated user', () => {
    expect(readersWithoutRelatedEntity({ entityAuthority: '' }, adminOnly)).toBe('any authenticated user');
    expect(readersWithoutRelatedEntity({ ...adminOnly, entityReadAuthority: '' }, adminOnly)).toBe('any authenticated user');
  });

  it('should tell nobody when every reader reads both, or the related entity is open to the users', () => {
    expect(readersWithoutRelatedEntity(adminOnly, adminOnly)).toBeUndefined();
    expect(readersWithoutRelatedEntity(byDefault, { ...adminOnly, entityReadAuthority: 'ROLE_USER' })).toBeUndefined();
    expect(readersWithoutRelatedEntity(byDefault, { ...adminOnly, entityReadAuthority: '' })).toBeUndefined();
    expect(readersWithoutRelatedEntity({ ...byDefault, entityReadAuthority: 'ROLE_VIEWER' }, byDefault)).toBeUndefined();
  });

  it('should tell the anonymous users of a related entity open to the authenticated ones only', () => {
    const anonymous = { ...adminOnly, entityReadAuthority: 'ROLE_USER,ROLE_ANONYMOUS' };
    expect(readersWithoutRelatedEntity(anonymous, byDefault)).toBe('ROLE_ANONYMOUS');
    expect(readersWithoutRelatedEntity(anonymous, { entityAuthority: '' })).toBe('ROLE_ANONYMOUS');
    expect(readersWithoutRelatedEntity(anonymous, anonymous)).toBeUndefined();
  });
});

describe('relatedEntityReaders', () => {
  const otherEntity = { entityAuthority: 'ROLE_ADMIN', primaryKey: { name: 'id' } };
  const entity = { entityAuthority: 'ROLE_ADMIN', entityReadAuthority: 'ROLE_USER' };

  it('should restrict the related record of an entity declaring who only reads it', () => {
    expect(relatedEntityReaders(entity, { otherEntity, otherEntityField: 'name' })).toEqual({
      nodejsShownProperties: ['id', 'name'],
      nodejsReadersWithoutRelated: 'ROLE_USER',
      nodejsRelatedRestricted: true,
    });
    expect(relatedEntityReaders({ ...entity, entityReadAuthority: '' }, { otherEntity, otherEntityField: 'id' })).toEqual({
      nodejsShownProperties: ['id'],
      nodejsReadersWithoutRelated: 'any authenticated user',
      nodejsRelatedRestricted: true,
    });
  });

  it('should only tell the readers of an entity declaring none', () => {
    expect(relatedEntityReaders({ entityAuthority: 'ROLE_USER' }, { otherEntity })).toMatchObject({
      nodejsReadersWithoutRelated: 'ROLE_USER',
      nodejsRelatedRestricted: false,
    });
  });

  it('should leave the built-in entities as they are', () => {
    expect(relatedEntityReaders(entity, { otherEntity: { ...otherEntity, builtInUser: true }, otherEntityField: 'login' })).toEqual({
      nodejsShownProperties: ['id', 'login'],
    });
  });
});
