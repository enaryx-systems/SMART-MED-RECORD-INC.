import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import { SwaggerModule, DocumentBuilder } from "@nestjs/swagger";
import * as Sentry from "@sentry/nestjs";
import { AppModule } from "./app.module";
import { requestContextMiddleware } from "./common/audit/request-context";

// Initializing with an empty DSN is Sentry's own documented no-op path —
// nothing to gate manually when SENTRY_DSN is unset.
Sentry.init({ dsn: process.env.SENTRY_DSN });

/**
 * Browser origins allowed to call the API: CORS_ORIGINS (comma-separated,
 * `*` matches any run of characters, e.g. Vercel preview URLs), else
 * FRONTEND_URL, else the local web app.
 */
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function corsOrigins(): (string | RegExp)[] {
  const raw = process.env.CORS_ORIGINS || process.env.FRONTEND_URL || "http://localhost:3000";
  return raw
    .split(",")
    .map((o) => o.trim().replace(/\/$/, ""))
    .filter(Boolean)
    .map((o) =>
      o.includes("*") ? new RegExp(`^${o.split("*").map(escapeRegExp).join("[a-z0-9-]*")}$`) : o,
    );
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Lets the audit log record each caller's IP address.
  app.use(requestContextMiddleware);
  app.setGlobalPrefix("api");
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.enableCors({
    origin: corsOrigins(),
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
