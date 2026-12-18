import { describe, expect, it } from 'expect-node';

import { addYamlProperties } from './node-config.js';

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
});
