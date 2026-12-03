import BaseApplicationGenerator from 'generator-jhipster/generators/base-application';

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
          context: application,
        });
      },
    });
  }

  get [BaseApplicationGenerator.POST_WRITING]() {
    return this.asPostWritingTaskGroup({
      packageJsonDockerScripts({ application }) {
        // The build of the image of the application.
        this.packageJson.merge({
          scripts: {
            'ci:docker:build': `${application.clientPackageManager} run docker:build`,
            'docker:build': `docker build -t ${application.baseName.toLowerCase()} .`,
          },
        });
      },
    });
  }
}
