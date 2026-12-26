import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  controlPointNodes,
  controlPointSignature,
  planControlPointOrder,
  type ControlPointNode,
} from '@syncdrive/schedule-engine-core';
import { OperationOrder, OrderStatus } from '../database/entities/operation-order.entity';
import { MapService } from '../map/map.service';
import { SystemFoundationSettingsService } from '../system-health/system-foundation-settings.service';
import type { PlannedDispatch } from './dispatch.plan';

/** 多久以前發車的單還可能在路上（毫秒）；更早的單只看計畫，不查當時寫了什麼，也不用再等 */
const RECENT_MS = 3 * 3_600_000;
/** 過了發車時刻這麼久還沒發的單，就不會發了（補發最晚 300 秒） */
const NEVER_ISSUED_MS = 330_000;

/**
 * 訂單的控制點（payload.nodes）：這張單在每個控制點要等哪些單先過、最早幾點能到。
 *
 * 不帶的情況：系統設定停用控制點、地圖沒規劃過、規劃完又改過地圖。不帶就是原本的做法（車端看路口號誌）。
 * 空陣列跟不帶不一樣：空陣列＝照控制點走，只是這張單不用等誰。
 */
@Injectable()
export class ControlPointNodesService {
  private readonly logger = new Logger(ControlPointNodesService.name);

  constructor(
    private readonly maps: MapService,
    private readonly settings: SystemFoundationSettingsService,
    @InjectRepository(OperationOrder)
    private readonly orders: Repository<OperationOrder>,
  ) {}

  /** trips＝同一時間會在路上的全部任務（昨天延續的、今天的、調車）；回傳 due 裡每張單的控制點 */
  async nodesFor(
    due: readonly PlannedDispatch[],
    trips: readonly PlannedDispatch[],
    mapId: string | null | undefined,
  ): Promise<Map<string, ControlPointNode[]>> {
    const none = new Map<string, ControlPointNode[]>();
    if (!due.length || (await this.settings.get()).globalParams.controlPointsDisabled) return none;
    const topology = this.topology(mapId);
    if (!topology) return none;

    const moving = trips.filter((trip) => trip.kind !== 'maintenance');
    const now = Math.min(...due.map((item) => item.departAt));
    const recent = moving.filter((trip) => trip.departAt > now - RECENT_MS && trip.departAt < now + RECENT_MS);
    const rows = await this.orders.find({
      where: { id: In(recent.map((trip) => trip.orderId)) },
      select: { id: true, status: true, payload: true },
    });
    const issued = new Map<string, ControlPointNode[]>();
    /** 不會再擋路的單：已經結束、很久以前的、過了時間還沒發的 */
    const gone = new Set(moving.filter((trip) => trip.departAt <= now - RECENT_MS).map((trip) => trip.orderId));
    for (const row of rows) {
      const nodes = (row.payload as { nodes?: unknown } | null)?.nodes;
      issued.set(row.id, Array.isArray(nodes) ? (nodes as ControlPointNode[]) : []);
      if (row.status === OrderStatus.END || row.status === OrderStatus.FAULTED) gone.add(row.id);
    }
    for (const trip of recent) if (!issued.has(trip.orderId) && trip.departAt < now - NEVER_ISSUED_MS) gone.add(trip.orderId);

    const plan = planControlPointOrder(moving, topology, issued);
    if (!plan) return none;
    if (plan.dropped.length) {
      this.logger.warn(`控制點先後會互等，拿掉 ${plan.dropped.length} 筆等待`);
    }
    const all = controlPointNodes(moving, topology, plan);
    const out = new Map<string, ControlPointNode[]>();
    for (const { orderId } of due) {
      const nodes = all.get(orderId);
      if (!nodes) continue;
      out.set(
        orderId,
        nodes
          .map((node) => ({ ...node, after: node.after.filter((wait) => !gone.has(wait.order_id)) }))
          .filter((node) => node.after.length > 0 || node.not_before != null),
      );
    }
    return out;
  }

  /** 班表引用的地圖（沒記就用現行地圖）的路網；沒有有效的控制點規劃回 null */
  private topology(mapId: string | null | undefined): unknown {
    try {
      const { mapDocument } = mapId
        ? this.maps.getPublishedMapLibrary(mapId)
        : this.maps.getActivePublishedMapLibrary();
      const { areas, routes, pointTopology } = mapDocument as Record<string, any>;
      const signature = pointTopology?.controlPoints?.signature;
      if (!signature || signature !== controlPointSignature(areas, routes ?? [], pointTopology)) return null;
      return pointTopology;
    } catch (error) {
      this.logger.warn(`讀不到地圖的控制點，訂單不帶控制點：${(error as Error).message}`);
      return null;
    }
  }
}
