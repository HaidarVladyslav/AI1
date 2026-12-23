import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AnswersModule } from './answers/answers.module.js';
import { TicketsModule } from './tickets/tickets.module.js';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), TicketsModule, AnswersModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
