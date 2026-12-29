// @ts-check
import { createNeedleCallback } from 'generator-jhipster/generators/base-core/support';

/**
 * Adds a class to a list of classes at a needle, unless the list has it: known by its whole name, a class whose name ends
 * with it being another one (UserItemModule is not ItemModule). JHipster looks for the text it adds anywhere, whatever the
 * contentToCheck, unless a function adds it.
 * @param {{ needle: string, className: string }} item the needle, at the end of the list, and the class
 */
export const createClassListNeedleCallback = ({ needle, className }) =>
  createNeedleCallback({
    needle,
    contentToCheck: new RegExp(String.raw`(?<![\w$])${className.replaceAll('$', String.raw`\$`)},`),
    contentToAdd: (content, { needleLineIndex, indentPrefix }) =>
      `${content.slice(0, needleLineIndex)}${indentPrefix}${className},\n${content.slice(needleLineIndex)}`,
  });
