import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // ---------------------------------------------------------------------------
  // HTTP request logging
  // ---------------------------------------------------------------------------

  app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

  // ---------------------------------------------------------------------------
  // CORS
  // ---------------------------------------------------------------------------

  app.enableCors({
    origin: ['http://localhost:3000', 'http://localhost:3001'],
    credentials: true,
  });

  // ---------------------------------------------------------------------------
  // Swagger
  // ---------------------------------------------------------------------------

  const config = new DocumentBuilder()
    .setTitle('Identity Platform API')
    .setDescription('Authentication and identity management API')
    .setVersion('1.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Enter your JWT access token',
      },
      'access-token',
    )
    .addTag('Authentication', 'User registration and authentication')
    .addTag('Verification', 'Email verification')
    .build();

  const document = SwaggerModule.createDocument(app, config);

  SwaggerModule.setup('docs', app, document);

  // ---------------------------------------------------------------------------
  // Validation
  // ---------------------------------------------------------------------------

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  // ---------------------------------------------------------------------------
  // Global middleware
  // ---------------------------------------------------------------------------

  app.useGlobalInterceptors(new ResponseInterceptor());
  app.useGlobalFilters(new HttpExceptionFilter());
  app.use(cookieParser());

  // ---------------------------------------------------------------------------
  // Start
  // ---------------------------------------------------------------------------

  const port = process.env.PORT ?? 4000;

  await app.listen(port);

  console.log(`Identity Platform API running on http://localhost:${port}`);
}

bootstrap();
