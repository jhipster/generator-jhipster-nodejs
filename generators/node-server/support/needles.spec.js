import { describe, expect, it } from 'expect-node';

import { createClassListNeedleCallback } from './needles.js';

describe('createClassListNeedleCallback', () => {
  const list = (...lines) => `imports: [\n${lines.map(line => `    ${line}\n`).join('')}    // jhipster-needle-add-class - here\n  ],\n`;
  const add = (className, content) => createClassListNeedleCallback({ needle: 'add-class', className })(content, 'app.module.ts');

  it('adds a class before the needle, one whose name ends the one of another too', () => {
    expect(add('ItemModule', list('UserItemModule,'))).toBe(list('UserItemModule,', 'ItemModule,'));
    expect(add('UserItemModule', list('ItemModule,'))).toBe(list('ItemModule,', 'UserItemModule,'));
  });

  it('leaves a list having the class, formatted on a line too', () => {
    for (const content of [list('UserItemModule,', 'ItemModule,'), list('[UserItemModule, ItemModule, AuthModule],')]) {
      expect(add('ItemModule', content)).toBe(content);
    }
  });
});
