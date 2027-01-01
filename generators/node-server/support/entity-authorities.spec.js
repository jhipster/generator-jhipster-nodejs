import { describe, expect, it } from 'expect-node';

import { entityRoles, relatedEntityReaders } from './entity-authorities.js';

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

describe('relatedEntityReaders', () => {
  const otherEntity = { entityAuthority: 'ROLE_ADMIN', primaryKey: { name: 'id' } };
  const entity = { entityAuthority: 'ROLE_ADMIN', entityReadAuthority: 'ROLE_USER' };

  it('should restrict the related record of an entity declaring who only reads it', () => {
    expect(relatedEntityReaders(entity, { otherEntity, otherEntityField: 'name' })).toEqual({
      relatedEntityJsonProperties: ['id', 'name'],
      readersWithoutRelatedEntity: 'ROLE_USER',
      relatedEntityRestricted: true,
    });
    expect(relatedEntityReaders({ ...entity, entityReadAuthority: '' }, { otherEntity, otherEntityField: 'id' })).toEqual({
      relatedEntityJsonProperties: ['id'],
      readersWithoutRelatedEntity: 'any authenticated user',
      relatedEntityRestricted: true,
    });
  });

  it('should only tell the readers of an entity declaring none', () => {
    expect(relatedEntityReaders({ entityAuthority: 'ROLE_USER' }, { otherEntity })).toMatchObject({
      readersWithoutRelatedEntity: 'ROLE_USER',
      relatedEntityRestricted: false,
    });
  });

  it('should leave the built-in entities as they are', () => {
    expect(relatedEntityReaders(entity, { otherEntity: { ...otherEntity, builtInUser: true }, otherEntityField: 'login' })).toEqual({
      relatedEntityJsonProperties: ['id', 'login'],
    });
  });
});
