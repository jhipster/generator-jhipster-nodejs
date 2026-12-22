// @ts-check
import { parse, stringify } from 'yaml';

/** The line of a top-level property of a YAML configuration, its value in the next lines. */
const topLevel = key => new RegExp(`^${key.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')}:[ \\t]*(?:#.*)?$`, 'm');

/** The indentation of the first property below a top-level one, undefined when the next line with a value is not a property. */
const childIndent = (content, key) => {
  const line = topLevel(key).exec(content);
  return line ? /^(?:[ \t]*(?:#.*)?\r?\n)*( +)[\w'"]/.exec(content.slice(line.index + line[0].length))?.[1] : undefined;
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

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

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
