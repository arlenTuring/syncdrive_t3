import { Global, Module } from '@nestjs/common';
import { AccessControlModule } from '../access-control/access-control.module';
import { NotificationController } from './notification.controller';
import { NotificationService } from './notification.service';

/** 全域：各模組（車端事件、運行班表）都能直接發通知 */
@Global()
@Module({
  imports: [AccessControlModule],
  providers: [NotificationService],
  controllers: [NotificationController],
  exports: [NotificationService],
})
export class NotificationModule {}
