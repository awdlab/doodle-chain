import { Module } from '@nestjs/common';

import { AdminController } from './admin.controller.js';
import { ConfigModule } from './config.module.js';
import { IterationEditGateway } from './iteration-edit.gateway.js';
import { LobbyController } from './lobby.controller.js';
import { LobbyGateway } from './lobby.gateway.js';
import { MeController } from './me.controller.js';
import { DbService } from './services/db.service.js';
import { LegacyLinkService } from './services/legacy-link.service.js';
import { LobbyService } from './services/lobby.service.js';
import { MailService } from './services/mail.service.js';
import { WsService } from './services/ws.service.js';

@Module({
  imports: [ConfigModule],
  controllers: [MeController, LobbyController, AdminController],
  providers: [
    DbService,
    LobbyService,
    LegacyLinkService,
    MailService,
    WsService,
    LobbyGateway,
    IterationEditGateway,
  ],
})
export class AppModule {}
