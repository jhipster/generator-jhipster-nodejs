// @ts-check
/**
 * The sort the tests of an entity make by a column of a relationship to one it stores, like the resource tests of
 * JHipster Spring Boot: the relationship, a column of the related entity other than its id when it has one, and whether
 * it is the built-in user (whose password cannot be sorted by). Of a SQL database only: the relationships of MongoDB are
 * not relations of TypeORM, a list cannot be sorted by them. A restricted relationship (relatedEntityRestricted) is sorted
 * by a property it shows, and not by the other columns of the related entity, one of them the restricted column.
 */
export const toOneSortExample = entity => {
  const relationship = entity.relationships.find(
    relationship =>
      relationship.persistableRelationship && !relationship.collection && !relationship.notSortable && !relationship.otherEntity.embedded,
  );
  if (!relationship) return undefined;
  const { otherEntity } = relationship;
  const columns = otherEntity.fields.filter(field => !field.id && field.fieldSupportsSortBy).map(field => field.fieldName);
  const isRestricted = column =>
    Boolean(relationship.relatedEntityRestricted) && !relationship.relatedEntityJsonProperties.includes(column);
  return {
    property: relationship.propertyName,
    column: columns.find(column => !isRestricted(column)) ?? otherEntity.primaryKey.name,
    restrictedColumn: columns.find(isRestricted),
    builtInUser: Boolean(otherEntity.builtInUser),
  };
};
