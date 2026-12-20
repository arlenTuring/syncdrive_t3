import { Controller, Get, Query } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { FacilityService } from './facility.service';
import { RequirePermission } from '../access-control/access.guard';

// 路徑沒有 syncdrive-api 前綴，經 nginx 打不到，畫面也沒用到；先不列在文件裡
@ApiExcludeController()
@Controller('facility')
@RequirePermission('schedule.shift-list.view', 'schedule.maintenance.view', 'site.station.view', 'site.equipment.view')
export class FacilityController {
  constructor(private readonly facilityService: FacilityService) {}

  @Get('slots')
  async getSlots(@Query('zone') zone?: string) {
    if (zone) {
      return this.facilityService.findSlotsByZone(zone);
    }
    return this.facilityService.findAllSlots();
  }
}
