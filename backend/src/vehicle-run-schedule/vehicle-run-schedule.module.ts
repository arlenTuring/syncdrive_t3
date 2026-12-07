import { Module } from '@nestjs/common';
import { DispatchModule } from '../dispatch/dispatch.module';
import { OperatingDayModule } from '../operating-day/operating-day.module';
import { VehicleRunScheduleController } from './vehicle-run-schedule.controller';
import { VehicleRunScheduleService } from './vehicle-run-schedule.service';

@Module({
  imports: [DispatchModule, OperatingDayModule],
  controllers: [VehicleRunScheduleController],
  providers: [VehicleRunScheduleService],
})
export class VehicleRunScheduleModule {}
