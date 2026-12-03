import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import { SwaggerModule, DocumentBuilder } from "@nestjs/swagger";
import * as Sentry from "@sentry/nestjs";
import { AppModule } from "./app.module";

// Initializing with an empty DSN is Sentry's own documented no-op path —
// nothing to gate manually when SENTRY_DSN is unset.
Sentry.init({ dsn: process.env.SENTRY_DSN });

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix("api");
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.enableCors({
    origin: process.env.FRONTEND_URL ?? "http://localhost:3000",
    credentials: true,
    // Let the web app read each download's real file name (cross-origin
    // fetches can't see this header otherwise, and every file would be
    // saved as "download (n)").
    exposedHeaders: ["Content-Disposition"],
  });

  const config = new DocumentBuilder()
    .setTitle("Smart Med Records API")
    .setVersion("1.0")
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup("docs", app, document);

  const port = process.env.PORT ?? 4000;
  await app.listen(port);
}

bootstrap();
