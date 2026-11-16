import { ValidationPipe } from "@nestjs/common"
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import cookieParser from 'cookie-parser';
import 'dotenv/config';
import { validateEnv } from './config/env.validation.js';

validateEnv();

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.use(cookieParser());
  app.enableCors({
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // Remove unknown fields
      forbidNonWhitelisted: true, // Reject unknown fields
      transform: true // Convert input types
    })
  )
  await app.listen(process.env.PORT ?? 4000);
}
await bootstrap();
