import { NestFactory } from '@nestjs/core';
import * as fs from 'fs';
import * as path from 'path';
import { createOpenApiDocument } from '../src/common/swagger/swagger.config';

async function generateOpenApi() {
  process.env.JWT_SECRET =
    process.env.JWT_SECRET || 'dev_jwt_secret_for_openapi';
  process.env.JWT_REFRESH_SECRET =
    process.env.JWT_REFRESH_SECRET || 'dev_jwt_refresh_secret_for_openapi';
  // Force ImageBankModule routes into the OpenAPI spec even when IMAGE_BANK_DATABASE_URL is unset
  process.env.OPENAPI_GENERATE = 'true';

  // Require after setting OPENAPI_GENERATE=true so ImageBankModule.register() registers all 14 routes
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { AppModule } = require('../src/app.module');
  const app = await NestFactory.create(AppModule, { logger: false });

  const document = createOpenApiDocument(app);
  const serialized = `${JSON.stringify(document, null, 2)}\n`;
  const outputPath = path.join(process.cwd(), 'openapi.json');
  const checkOnly = process.argv.includes('--check');

  await app.close();

  if (checkOnly) {
    const existing = fs.existsSync(outputPath)
      ? fs.readFileSync(outputPath, 'utf8')
      : '';
    if (existing !== serialized) {
      console.error(
        'OpenAPI drift detected: openapi.json is out of sync. Run `npm run openapi:generate` and commit the updated file.',
      );
      process.exit(1);
    }
    console.log('OpenAPI specification is up to date.');
    return;
  }

  fs.writeFileSync(outputPath, serialized, 'utf8');
  console.log(`OpenAPI specification exported successfully to ${outputPath}`);
}

generateOpenApi().catch((err) => {
  console.error('Error generating OpenAPI spec:', err);
  process.exit(1);
});
