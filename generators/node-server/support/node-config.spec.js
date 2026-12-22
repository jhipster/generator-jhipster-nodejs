import { describe, expect, it } from 'expect-node';

import { addYamlProperties, commentMergedProperties } from './node-config.js';

const content = `server:
  port: 8081

jhipster:
  mail: # the mail properties
    from: app@localhost

# ===================================================================
# Application specific properties
# ===================================================================

# application:
`;

describe('addYamlProperties', () => {
  it('should write a new property with its comment before the properties of the application, the other lines kept', () => {
    expect(addYamlProperties(content, { cloud: { consul: { enabled: false, id: 'app:${random.value}' } } }, 'The registration\nin Consul.'))
      .toBe(`server:
  port: 8081

jhipster:
  mail: # the mail properties
    from: app@localhost

# The registration
# in Consul.
cloud:
  consul:
    enabled: false
    id: app:\${random.value}

# ===================================================================
# Application specific properties
# ===================================================================

# application:
`);
  });

  it('should write a new property at the end of a file without the properties of the application', () => {
    expect(addYamlProperties('server:\n  port: 8081\n', { cloud: { enabled: true } })).toBe(
      'server:\n  port: 8081\n\ncloud:\n  enabled: true\n',
    );
  });

  it('should write the new properties of a property of the file after its line', () => {
    expect(addYamlProperties(content, { jhipster: { security: { 'content-security-policy': "default-src 'self'" } } })).toContain(
      "jhipster:\n  security:\n    content-security-policy: default-src 'self'\n  mail: # the mail properties\n",
    );
    expect(addYamlProperties(content, { jhipster: { security: { csp: 'none' } } }, 'The desktop app:\nits scripts only.')).toContain(
      'jhipster:\n  # The desktop app:\n  # its scripts only.\n  security:\n    csp: none\n  mail: # the mail properties\n',
    );
  });

  it('should leave to a merge of the document the properties of a property the file has deeper, or a value replaced', () => {
    expect(addYamlProperties(content, { jhipster: { mail: { from: 'other@localhost' } } })).toBeUndefined();
    expect(addYamlProperties(content, { server: 8080 })).toBeUndefined();
  });

  it('should leave to a merge of the document the properties of a property with its value in its line, or of a list', () => {
    expect(addYamlProperties('cloud: {}\n', { cloud: { enabled: true } })).toBeUndefined();
    expect(addYamlProperties('port: 8080\n', { port: 9090 })).toBeUndefined();
    expect(addYamlProperties('server:\n  - a\n', { server: { port: 8081 } })).toBeUndefined();
    expect(addYamlProperties("logging:\n  'level': 1\n", { logging: { level: 2 } })).toBeUndefined();
  });

  it('should leave the file as it is for an empty object of a property it has', () => {
    expect(addYamlProperties(content, { server: {} }, 'The server.')).toBe(content);
  });

  it('should ignore the undefined properties', () => {
    expect(addYamlProperties(content, { cloud: undefined, server: { host: undefined } })).toBe(content);
    expect(addYamlProperties('server:\n  port: 8081\n', { cloud: undefined, info: { name: 'app', id: undefined } }, 'The info.')).toBe(
      'server:\n  port: 8081\n\n# The info.\ninfo:\n  name: app\n',
    );
  });

  it('should write the new properties with the indentation of the ones of the file', () => {
    expect(addYamlProperties('cloud:\n\n    # the host\n    host: localhost\n', { cloud: { consul: { enabled: true } } }, 'Consul.')).toBe(
      'cloud:\n    # Consul.\n    consul:\n      enabled: true\n\n    # the host\n    host: localhost\n',
    );
    expect(addYamlProperties('cloud:\n', { cloud: { enabled: true } })).toBe('cloud:\n  enabled: true\n');
    expect(addYamlProperties('cloud:\n  { host: localhost }\n', { cloud: { enabled: true } })).toBeUndefined();
  });

  it('should match the name of a property literally', () => {
    expect(addYamlProperties('cloudXconsul:\n  id: a\ncloud.consul:\n  id: b\n', { 'cloud.consul': { enabled: true } })).toBe(
      'cloudXconsul:\n  id: a\ncloud.consul:\n  enabled: true\n  id: b\n',
    );
  });

  it('should write the comment before the first property added', () => {
    expect(addYamlProperties('server:\n  port: 8081\n', { server: {}, cloud: { enabled: true }, info: { id: 1 } }, 'The cloud.')).toBe(
      'server:\n  port: 8081\n\n# The cloud.\ncloud:\n  enabled: true\n\ninfo:\n  id: 1\n',
    );
  });

  it('should write the new properties next to ones whose names start with a symbol', () => {
    expect(addYamlProperties('cloud:\n  /health: localhost\n', { cloud: { enabled: true } }, 'The cloud.')).toBe(
      'cloud:\n  # The cloud.\n  enabled: true\n  /health: localhost\n',
    );
  });

  it('should write a value that is not a plain object as it is', () => {
    const startedAt = new Date(0);
    expect(addYamlProperties('server:\n  port: 8081\n', { cloud: { startedAt } })).toBe(
      'server:\n  port: 8081\n\ncloud:\n  startedAt: 1970-01-01T00:00:00.000Z\n',
    );
    expect(addYamlProperties('server:\n  port: 8081\n', { server: startedAt })).toBeUndefined();
  });
});

describe('commentMergedProperties', () => {
  const before = 'jhipster:\n  mail:\n    from: app@localhost\n';

  it('should write the comment before the first top-level property added', () => {
    expect(
      commentMergedProperties(
        'jhipster:\n  mail:\n    from: x\ncloud:\n  enabled: true\n',
        before,
        { jhipster: { mail: { from: 'x' } }, cloud: { enabled: true } },
        'The cloud,\nits registration.',
      ),
    ).toBe('jhipster:\n  mail:\n    from: x\n\n# The cloud,\n# its registration.\ncloud:\n  enabled: true\n');
  });

  it('should write the comment before the first property added to one of the file', () => {
    expect(
      commentMergedProperties(
        'jhipster:\n  mail:\n    from: x\n  security:\n    csp: none\n',
        before,
        { jhipster: { mail: { from: 'x' }, security: { csp: 'none' } } },
        'The scripts.',
      ),
    ).toBe('jhipster:\n  mail:\n    from: x\n  # The scripts.\n  security:\n    csp: none\n');
  });

  it('should leave the content as it is without a comment, or without a property added', () => {
    const merged = 'jhipster:\n  mail:\n    from: x\n';
    expect(commentMergedProperties(merged, before, { jhipster: { mail: { from: 'x' } } }, 'The mail.')).toBe(merged);
    expect(commentMergedProperties(merged, before, { cloud: {} })).toBe(merged);
  });
});
