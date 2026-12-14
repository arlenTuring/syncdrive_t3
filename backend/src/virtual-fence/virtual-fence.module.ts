import { Module } from '@nestjs/common';
import { AccessControlModule } from '../access-control/access-control.module';
import { SystemHealthModule } from '../system-health/system-health.module';
import { VirtualFenceController } from './virtual-fence.controller';
import { VirtualFenceService } from './virtual-fence.service';

@Module({
  imports: [AccessControlModule, SystemHealthModule],
  controllers: [VirtualFenceController],
  providers: [VirtualFenceService],
})
export class VirtualFenceModule {}
