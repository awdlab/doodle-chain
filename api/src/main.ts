import { writeFileSync } from 'fs';

import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import express from 'express';

import { AppModule } from './app.module.js';
import { auth } from './auth/auth.js';
import { SupertokensExceptionFilter } from './auth/auth.filter.js';
import { DbService } from './services/db.service.js';
import { LobbyService } from './services/lobby.service.js';
import { WsService } from './services/ws.service.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const wsService = app.get(WsService);
  const lobbyService = app.get(LobbyService);
  // The ops backup: it asks for a consistent copy (data/backup.db) with SIGUSR2, then picks it up.
  const db = app.get(DbService);
  process.on('SIGUSR2', () => {
    db.backup().catch(e => console.error('Db: backup failed', e));
  });

  // Served on the app's own origin under /api (Traefik routes /api and /socket.io here), so the shared
  // session cookie and its refresh (/api/auth/session/refresh) work without CORS.
  app.setGlobalPrefix('api');
  app.use(auth.middleware);
  // Called by the account app (no session; Bearer GRANT_SECRET), before the terms gate.
  app
    .getHttpAdapter()
    .getInstance()
    .post(
      '/api/account/:event',
      express.json(),
      auth.hooks({
        secret: process.env.GRANT_SECRET ?? '',
        onDeleteUser: userId => lobbyService.deleteLobbiesOfUser(userId),
        onExportUser: userId => lobbyService.exportLobbiesOfUser(userId),
      })
    );
  app.use('/api', auth.requireTerms);
  app.useGlobalFilters(new SupertokensExceptionFilter());

  const options = new DocumentBuilder()
    .setTitle('PaintIncrementApi')
    .setDescription('The API definition for Paint Increment')
    .setVersion('1.0')
    .build();

  const document = SwaggerModule.createDocument(app, options);
  const outputPath = `${process.cwd()}/swagger.json`;
  writeFileSync(outputPath, JSON.stringify(document), { encoding: 'utf8' });
  SwaggerModule.setup('api/docs', app, document);

  const s = app.getHttpServer();
  wsService.init(s);
  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
