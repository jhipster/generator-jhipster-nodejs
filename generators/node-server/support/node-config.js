// @ts-check
import { isMap, isScalar, parse, parseDocument, stringify } from 'yaml';

/** The line of a top-level property of a YAML configuration, its value in the next lines. */
const topLevel = key => new RegExp(`^${key.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')}:[ \\t]*(?:#.*)?$`, 'm');

/** The indentation of the first property below a top-level one, undefined when the next line with a value is not a property. */
const childIndent = (content, key) => {
  const line = topLevel(key).exec(content);
  return line ? /^(?:[ \t]*(?:#.*)?\r?\n)*( +)[^\s#&*!|>?%@`,[\]{}-]/.exec(content.slice(line.index + line[0].length))?.[1] : undefined;
};

/** The banner before the properties of the application, which the properties added are written before. */
const APPLICATION_PROPERTIES_BANNER = /^# =+\n# Application specific properties$/m;

/** The YAML of properties, as the configuration files write it: no line folded, each line indented. */
const yamlOf = (properties, indent = '') =>
  stringify(properties, { lineWidth: 0 })
    .trimEnd()
    .split('\n')
    .map(line => `${indent}${line}`)
    .join('\n');

/** A plain object, the only value merged by its properties: another one, like a date, is a value written as it is. */
const isObject = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));

/** The properties without the undefined ones, at every depth, which a merge ignores too. */
const definedOf = properties =>
  Object.fromEntries(
    Object.entries(properties)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [key, isObject(value) ? definedOf(value) : value]),
  );

/**
 * The content of a YAML configuration file with properties added, its other lines and their comments left as they are:
 * - a new top-level property is written, with its comment, before the banner of the properties of the application (at the
 *   end without it);
 * - the properties of a top-level property the file has are written right after its line, with the comment at their
 *   indentation, when it has none of them yet.
 * The properties of a property the file already has deeper, or of one with its value in its line, are not merged as text:
 * undefined is returned, for the file to be merged as a YAML document.
 * @param {string} content
 * @param {Record<string, any>} config
 * @param {string} [comment]
 * @returns {string | undefined}
 */
export const addYamlProperties = (content, config, comment) => {
  let result = content;
  let pendingComment = comment;
  // The comment, written once: before the first property added.
  const commentLines = indent => {
    const lines = pendingComment ? pendingComment.split('\n').map(line => `${indent}# ${line}\n`) : [];
    pendingComment = undefined;
    return lines.join('');
  };
  for (const [key, value] of Object.entries(definedOf(config))) {
    const properties = parse(result) ?? {};
    if (Object.hasOwn(properties, key)) {
      const current = properties[key] ?? {};
      if (!isObject(value) || !isObject(current) || !topLevel(key).test(result)) return undefined;
      const children = Object.keys(value);
      if (children.some(child => Object.hasOwn(current, child))) return undefined;
      if (children.length > 0) {
        const indent = Object.keys(current).length > 0 ? childIndent(result, key) : '  ';
        if (!indent) return undefined;
        result = result.replace(topLevel(key), line => `${line}\n${commentLines(indent)}${yamlOf(value, indent)}`);
      }
    } else {
      const block = `${commentLines('')}${yamlOf({ [key]: value })}\n`;
      result = APPLICATION_PROPERTIES_BANNER.test(result)
        ? result.replace(APPLICATION_PROPERTIES_BANNER, banner => `${block}\n${banner}`)
        : `${result.trimEnd()}\n\n${block}`;
    }
  }
  return result;
};

/**
 * The content of a YAML configuration file merged with properties as a document, with the comment before the first property
 * it did not have, as addYamlProperties writes it: a top-level one, or one of a top-level property it had.
 * @param {string} merged the content after the merge
 * @param {string} content the content before it
 * @param {Record<string, any>} config the properties merged
 * @param {string} [comment]
 * @returns {string}
 */
export const commentMergedProperties = (merged, content, config, comment) => {
  if (!comment) return merged;
  const before = parse(content) ?? {};
  const document = parseDocument(merged);
  for (const [key, value] of Object.entries(definedOf(config))) {
    const isNew = !Object.hasOwn(before, key);
    const current = isObject(before[key]) ? before[key] : {};
    const added = isNew ? key : isObject(value) && Object.keys(value).find(child => !Object.hasOwn(current, child));
    const map = isNew ? document.contents : document.get(key, true);
    const node = added && isMap(map) ? map.items.find(item => isScalar(item.key) && String(item.key.value) === added)?.key : undefined;
    if (isScalar(node)) {
      node.commentBefore = comment
        .split('\n')
        .map(line => ` ${line}`)
        .join('\n');
      node.spaceBefore = isNew;
      return document.toString({ lineWidth: 0 });
    }
  }
  return merged;
};
