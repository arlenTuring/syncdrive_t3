import { Module } from '@nestjs/common';
import { SystemUpdateController } from './system-update.controller';

@Module({ controllers: [SystemUpdateController] })
export class SystemUpdateModule {}
