import { DocumentBuilder, getSchemaPath, SwaggerModule } from '@nestjs/swagger';
import { INestApplication } from '@nestjs/common';
import { ErrorResponseDto } from './common/errors/error-response.dto';

export function setupSwagger(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle('Hosting API')
    .setDescription('API documentation for Hosting System')
    .setVersion('1.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        name: 'JWT',
        description: 'Enter JWT token',
        in: 'header',
      },
      'JWT-auth',
    )
    .addSecurityRequirements('JWT-auth')
    .addGlobalResponse({
      status: 'default',
      description: 'Any error',
      content: {
        'application/json': {
          schema: { $ref: getSchemaPath(ErrorResponseDto) },
        },
      },
    })
    .build();

  const document = SwaggerModule.createDocument(app, config, {
    extraModels: [ErrorResponseDto],
  });
  SwaggerModule.setup('api', app, document, {
    swaggerOptions: {
      persistAuthorization: true,
    },
  });
}
