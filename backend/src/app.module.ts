import { NotificationModule } from './notification/notification.module';
import { VirtualFenceModule } from './virtual-fence/virtual-fence.module';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { MqttModule } from './mqtt/mqtt.module';
import { RedisModule } from './redis/redis.module';
import { EventsModule } from './events/events.module';
import { OperatingDayModule } from './operating-day/operating-day.module';
import { PartnerApiKey } from './database/entities/partner-api-key.entity';
import { PartnerAccessModule } from './partner-access/partner-access.module';
import { Vehicle } from './database/entities/vehicle.entity';
import { OperationOrder } from './database/entities/operation-order.entity';
import { CommandLog } from './database/entities/command-log.entity';
import { SecurityEventLog } from './database/entities/security-event-log.entity';
import { TelemetryLog } from './database/entities/telemetry-log.entity';
import { OperatorActionLog } from './database/entities/operator-action-log.entity';
import { SpeedLimitConfig } from './database/entities/speed-limit-config.entity';
import { JunctionInterlockLog } from './database/entities/junction-interlock-log.entity';
import { FieldEquipmentStatus } from './database/entities/field-equipment-status.entity';
import { FacilitySlot } from './database/entities/facility-slot.entity';
import { SlotStatus_ } from './database/entities/slot-status.entity';
import { CapacityTrendDemoPoint } from './database/entities/capacity-trend-demo-point.entity';
import { OperationRoute } from './database/entities/operation-route.entity';
import { OperationRouteStation } from './database/entities/operation-route-station.entity';
import { OperationRouteStationAction } from './database/entities/operation-route-station-action.entity';
import { OrderActionState } from './database/entities/order-action-state.entity';
import { OrderEvent } from './database/entities/order-event.entity';
import { TimeTemplate } from './database/entities/time-template.entity';
import { MaintenanceTask } from './database/entities/maintenance-task.entity';
import { OperationShift } from './database/entities/operation-shift.entity';
import { MediaLibraryItem } from './database/entities/media-library-item.entity';
// 後勤管理層（權限、日誌、系統基礎）——依第02584K章 2.2.3 規劃建立
import { Account } from './database/entities/account.entity';
import { Role } from './database/entities/role.entity';
import { Permission } from './database/entities/permission.entity';
import { RolePermission } from './database/entities/role-permission.entity';
import { AccountRole } from './database/entities/account-role.entity';
import { LoginLog } from './database/entities/login-log.entity';
import { PermissionChangeLog } from './database/entities/permission-change-log.entity';
import { AccountSession } from './database/entities/account-session.entity';
import { SystemSetting } from './database/entities/system-setting.entity';
import { Notification } from './database/entities/notification.entity';
// 營運全景圖台版面——原僅存於瀏覽器 localStorage，改為伺服器端保存
import { DashboardPlane } from './database/entities/dashboard-plane.entity';
// 場域圖資與媒體排程——原僅存於瀏覽器 localStorage 或伺服器端 JSON 檔
import { MapEntity } from './database/entities/map.entity';
import { MapVersion } from './database/entities/map-version.entity';
import { MediaSchedule } from './database/entities/media-schedule.entity';
import {
  MediaPlayBatch,
  MediaPlayDelivery,
  MediaPlaySchedule,
  MediaPlayScheduleItem,
} from './database/entities/media-play-schedule.entities';
// 原僅存於瀏覽器 localStorage 的系統資產與流程狀態
import { DataSource_ } from './database/entities/data-source.entity';
import { VehicleDefinition } from './database/entities/vehicle-definition.entity';
import { ModuleDashboardPage } from './database/entities/module-dashboard-page.entity';
import { ScheduleAdjustRequest } from './database/entities/schedule-adjust-request.entity';
import { OrderModule } from './order/order.module';
import { CommandModule } from './command/command.module';
import { VehicleModule } from './vehicle/vehicle.module';
import { DatasourceModule } from './datasource/datasource.module';
import { FacilityModule } from './facility/facility.module';
import { OperationMetricsModule } from './operation-metrics/operation-metrics.module';
import { MapActivationModule } from './map-activation/map-activation.module';
import { DemoSimulationModule } from './demo/demo-simulation.module';
import { MapModule } from './map/map.module';
import { TimeTemplateModule } from './time-template/time-template.module';
import { MaintenanceTaskModule } from './maintenance-task/maintenance-task.module';
import { OperationShiftModule } from './operation-shift/operation-shift.module';
import { DispatchModule } from './dispatch/dispatch.module';
import { MediaLibraryModule } from './media-library/media-library.module';
import { EventLogModule } from './event-log/event-log.module';
import { VideoModule } from './video/video.module';
import { VIDEO_ENTITIES } from './database/entities/video.entities';
import { AuditModule } from './audit/audit.module';
import { VehicleDefinitionModule } from './vehicle-definition/vehicle-definition.module';
import { ScheduleAdjustModule } from './schedule-adjust/schedule-adjust.module';
import { DashboardPlaneModule } from './dashboard-plane/dashboard-plane.module';
import { DevLogModule } from './dev-log/dev-log.module';
import { SystemHealthModule } from './system-health/system-health.module';
import { DatabaseInitService } from './database/database-init.service';
import { DataAdminAudit } from './database/entities/data-admin-audit.entity';
import { DataAdminModule } from './data-admin/data-admin.module';
import { SystemUpdateModule } from './system-update/system-update.module';
import { VehicleRotationModule } from './vehicle-rotation/vehicle-rotation.module';
import { VehicleRunScheduleModule } from './vehicle-run-schedule/vehicle-run-schedule.module';
import { DegradedOperationPlan } from './database/entities/degraded-operation-plan.entity';
import { DegradedOperationExecution } from './database/entities/degraded-operation-execution.entity';
import { DegradedOperationEvent } from './database/entities/degraded-operation-event.entity';
import { DegradedOperationDraft } from './database/entities/degraded-operation-draft.entity';
import { DegradedOperationModule } from './degraded-operation/degraded-operation.module';
import { OperationStatusModule } from './operation-status/operation-status.module';
import { AccessControlModule } from './access-control/access-control.module';
import {
  DegradedReplayFrame,
  DegradedReplayMap,
  DegradedReplaySession,
} from './database/entities/degraded-replay.entities';
import {
  VehicleHistoryFrame,
  VehicleHistoryGap,
  VehicleHistorySegment,
  VehicleHistoryStreamKey,
} from './database/entities/vehicle-history.entities';
import { VehicleHistoryModule } from './vehicle-history/vehicle-history.module';
import {
  DataCleanupJob,
  DataCleanupPlan,
  DataRetentionPolicy,
} from './database/entities/data-retention.entities';
import { SystemBackupRun, SystemBackupSettings } from './database/entities/system-backup.entities';
import { ScheduledOrderEntry } from './database/entities/scheduled-order-entry.entity';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        host: configService.get<string>('DB_HOST', '127.0.0.1'),
        port: configService.get<number>('DB_PORT', 5432),
        username: configService.get<string>('DB_USER', 'syncdrive_user'),
        password: configService.get<string>(
          'DB_PASSWORD',
          'syncdrive_password',
        ),
        database: configService.get<string>('DB_NAME', 'syncdrive_t3'),
        entities: [
          Vehicle,
          OperationOrder,
          CommandLog,
          SecurityEventLog,
          TelemetryLog,
          OperatorActionLog,
          SpeedLimitConfig,
          JunctionInterlockLog,
          FieldEquipmentStatus,
          FacilitySlot,
          SlotStatus_,
          CapacityTrendDemoPoint,
          OperationRoute,
          OperationRouteStation,
          OperationRouteStationAction,
          OrderActionState,
          OrderEvent,
          TimeTemplate,
          MaintenanceTask,
          OperationShift,
          MediaLibraryItem,
          // 後勤管理層：帳號、角色、功能權限與其綁定關係
          Account,
          Role,
          Permission,
          RolePermission,
          AccountRole,
          // 後勤管理層：登入登出與權限異動稽核
          LoginLog,
          PermissionChangeLog,
          AccountSession,
          // 後勤管理層：系統參數與全域通知
          SystemSetting,
          Notification,
          // 營運核心層：全景圖台版面
          DashboardPlane,
          // 資源配置層：場域圖資版本庫與媒體排程
          MapEntity,
          MapVersion,
          MediaSchedule,
          MediaPlaySchedule,
          MediaPlayScheduleItem,
          MediaPlayBatch,
          MediaPlayDelivery,
          // 圖台資料來源、載具外觀定義、模組頁面對應、班表調整簽核
          DataSource_,
          VehicleDefinition,
          ModuleDashboardPage,
          ScheduleAdjustRequest,
          DegradedOperationPlan,
          DegradedOperationExecution,
          DegradedOperationEvent,
          DegradedOperationDraft,
          DegradedReplaySession,
          DegradedReplayMap,
          DegradedReplayFrame,
          // 一般運行歷史（運行管理紀錄回放）
          VehicleHistoryFrame,
          VehicleHistorySegment,
          VehicleHistoryGap,
          VehicleHistoryStreamKey,
          DataAdminAudit,
          DataRetentionPolicy,
          SystemBackupSettings,
          SystemBackupRun,
          DataCleanupPlan,
          DataCleanupJob,
          ScheduledOrderEntry,
          // 對外存取層：發給協力廠商、帶有效期的 API 金鑰
          PartnerApiKey,
          // 影像監控與歷史錄影
          ...VIDEO_ENTITIES,
        ],
        /** 正式結構由 deploy/migrate.sh 管理；synchronize 僅供明確開啟的本機開發。 */
        synchronize: (() => {
          const explicit = configService
            .get<string>('DB_SYNCHRONIZE', '')
            .trim();
          if (explicit) return explicit.toLowerCase() === 'true';
          return (
            configService.get<string>('NODE_ENV', 'development') !==
            'production'
          );
        })(),
        logging: configService.get<string>('DB_LOGGING', 'false') === 'true',
        retryAttempts: 15,
        retryDelay: 2000,
      }),
      inject: [ConfigService],
    }),
    MqttModule,
    RedisModule,
    EventsModule,
    OperatingDayModule,
    OrderModule,
    CommandModule,
    VehicleModule,
    DatasourceModule,
    FacilityModule,
    OperationMetricsModule,
    MapActivationModule,
    DemoSimulationModule,
    MapModule,
    TimeTemplateModule,
    MaintenanceTaskModule,
    OperationShiftModule,
    DispatchModule,
    MediaLibraryModule,
    AuditModule,
    EventLogModule,
    VideoModule,
    VehicleDefinitionModule,
    ScheduleAdjustModule,
    DashboardPlaneModule,
    DevLogModule,
    PartnerAccessModule,
    SystemHealthModule,
    DataAdminModule,
    SystemUpdateModule,
    VehicleRotationModule,
    VehicleRunScheduleModule,
    NotificationModule,
    VirtualFenceModule,
    DegradedOperationModule,
    OperationStatusModule,
    AccessControlModule,
    VehicleHistoryModule,
  ],
  controllers: [AppController],
  providers: [AppService, DatabaseInitService],
})
export class AppModule {}
