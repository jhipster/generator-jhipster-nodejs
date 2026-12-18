// @ts-check
import { stringify } from 'yaml';

/** The line of a top-level property of a YAML configuration. */
const topLevel = key => new RegExp(`^${key}:[ \\t]*(?:#.*)?$`, 'm');

/** The banner before the properties of the application, which the properties added are written before. */
const APPLICATION_PROPERTIES_BANNER = /^# =+\n# Application specific properties$/m;

/** The YAML of properties, as the configuration files write it: no line folded, each line indented. */
const yamlOf = (properties, indent = '') =>
  stringify(properties, { lineWidth: 0 })
    .trimEnd()
    .split('\n')
    .map(line => `${indent}${line}`)
    .join('\n');

/** The lines of the block of a top-level property: from its line to the next top-level property. */
const blockOf = (content, key) => {
  const start = content.search(topLevel(key));
  const rest = content.slice(start).split('\n');
  const end = rest.findIndex((line, index) => index > 0 && /^[^\s#]/.test(line));
  return (end === -1 ? rest : rest.slice(0, end)).join('\n');
};

/**
 * The content of a YAML configuration file with properties added, its other lines and their comments left as they are:
 * - a new top-level property is written, with its comment, before the banner of the properties of the application (at the
 *   end without it);
 * - the properties of a top-level property the file has are written right after its line, with the comment at their
 *   indentation, when it has none of them yet.
 * The properties of a property the file already has deeper are not merged as text: undefined is returned, for the file to
 * be merged as a YAML document.
 * @param {string} content
 * @param {Record<string, any>} config
 * @param {string} [comment]
 * @returns {string | undefined}
 */
export const addYamlProperties = (content, config, comment) => {
  let result = content;
  for (const [index, [key, value]] of Object.entries(config).entries()) {
    const commentLines = indent => (index === 0 && comment ? comment.split('\n').map(line => `${indent}# ${line}\n`) : []).join('');
    if (topLevel(key).test(result)) {
      const mergeable = value !== null && typeof value === 'object' && !Array.isArray(value);
      if (!mergeable || Object.keys(value).some(child => new RegExp(`^  ${child}:`, 'm').test(blockOf(result, key)))) return undefined;
      result = result.replace(topLevel(key), line => `${line}\n${commentLines('  ')}${yamlOf(value, '  ')}`);
    } else {
      const block = `${commentLines('')}${yamlOf({ [key]: value })}\n`;
      result = APPLICATION_PROPERTIES_BANNER.test(result)
        ? result.replace(APPLICATION_PROPERTIES_BANNER, banner => `${block}\n${banner}`)
        : `${result.trimEnd()}\n\n${block}`;
    }
  }
  return result;
};
