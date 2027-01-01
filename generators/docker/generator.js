import BaseApplicationGenerator from 'generator-jhipster/generators/base-application';
import { mutateDefaults } from 'generator-jhipster/utils';

export default class extends BaseApplicationGenerator {
  constructor(args, opts, features) {
    super(args, opts, { ...features, sbsBlueprint: true });
  }

  get [BaseApplicationGenerator.PREPARING]() {
    return this.asPreparingTaskGroup({
      async preparingTemplateTask({ application }) {
        // The app service, which docker:bootstrap adds too: the bootstrap alone runs for a deployment.
        if (!application.dockerServices.includes('app')) application.dockerServices.push('app');
      },
    });
  }

  get [BaseApplicationGenerator.WRITING]() {
    return this.asWritingTaskGroup({
      async writeDockerFiles({ application }) {
        // The image of the application and the Docker parts of the README, merged after the ones of README.md.jhi.nodejs.
        await this.writeFiles({
          blocks: [{ templates: ['Dockerfile', '.dockerignore', 'README.md.jhi.nodejs-docker'] }],
          // The version of pnpm by itself: JHipster gives a Dockerfile no object of the application, but the ones it allows.
          context: { ...application, nodePnpmVersion: application.nodeDependencies.pnpm },
        });
      },
    });
  }

  get [BaseApplicationGenerator.POST_PREPARING]() {
    return this.asPostPreparingTaskGroup({
      packageJsonDockerScripts({ application }) {
        // The build of the image of the application, in the scripts of the root package.json (see node-server).
        mutateDefaults(application.packageJsonScripts, {
          'ci:docker:build': `${application.clientPackageManager} run docker:build`,
          'docker:build': `docker build -t ${application.baseName.toLowerCase()} .`,
        });
      },
    });
  }
}
