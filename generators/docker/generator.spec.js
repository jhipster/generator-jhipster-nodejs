import { beforeAll, describe, expect, it } from 'expect-node';

import { defaultHelpers as helpers, result } from 'generator-jhipster/testing';

const SUB_GENERATOR = 'docker';
const BLUEPRINT_NAMESPACE = `jhipster:${SUB_GENERATOR}`;

describe('SubGenerator docker of nodejs JHipster blueprint', () => {
  describe('run', () => {
    beforeAll(async function () {
      await helpers
        .run(BLUEPRINT_NAMESPACE)
        .withJHipsterConfig()
        .withOptions({
          ignoreNeedlesError: true,
        })
        .withJHipsterGenerators()
        .withConfiguredBlueprint()
        .withBlueprintConfig({});
    });

    it('should match the files snapshot', () => {
      expect(result.getStateSnapshot()).toMatchSnapshot();
    });

    it('should publish the application on the loopback interface of the host, like JHipster Spring Boot', () => {
      result.assertFileContent('docker/app.yml', '- 127.0.0.1:8080:8080');
    });

    it('should name the database host like the service of its docker compose files, a deployment prefixing it', () => {
      result.assertFileContent('docker/app.yml', '- DATABASE_HOST=postgresql\n');
    });
  });

  describe('with pnpm', () => {
    const generate = config =>
      helpers
        .run(BLUEPRINT_NAMESPACE)
        .withJHipsterConfig({ nodePackageManager: 'pnpm', ...config })
        .withOptions({ ignoreNeedlesError: true })
        .withJHipsterGenerators()
        .withConfiguredBlueprint();
    const install = 'pnpm install --prod --frozen-lockfile --ignore-scripts --filter ./server';

    describe('of an application', () => {
      beforeAll(async function () {
        await generate({});
      });

      it('should install and build with pnpm, the versions of its lock file', () => {
        result.assertFileContent('Dockerfile', /RUN npm install --global pnpm@['\w.-]+\n/);
        result.assertFileContent('Dockerfile', 'COPY package.json pnpm-*.yaml ./\n');
        result.assertFileContent('Dockerfile', 'RUN pnpm install --ignore-scripts\n');
        result.assertFileContent('Dockerfile', 'RUN pnpm --filter ./server run build\n');
        result.assertFileContent('Dockerfile', 'RUN pnpm --filter ./client run build\n');
        result.assertFileContent('Dockerfile', 'COPY --from=build /usr/src/app/pnpm-lock.yaml /usr/src/app/pnpm-workspace.yaml ./\n');
        result.assertFileContent('Dockerfile', `${install} && rm -rf "$(pnpm store path)" /root/.cache\n`);
        result.assertNoFileContent('Dockerfile', /package-lock|npm ci|npm run|printf/);
      });
    });

    describe('of an application of a workspace of applications', () => {
      beforeAll(async function () {
        await generate({ monorepository: true, skipClient: true });
      });

      it('should write its workspaces, the file of pnpm being at the root of the workspace', () => {
        result.assertFileContent(
          'Dockerfile',
          String.raw`RUN printf 'packages:\n  - server\nallowBuilds:\n  better-sqlite3: true\n' > pnpm-workspace.yaml`,
        );
        result.assertFileContent('Dockerfile', install);
      });
    });
  });
});
