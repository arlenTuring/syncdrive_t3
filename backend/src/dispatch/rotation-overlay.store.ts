import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { OperatingClockService } from '../operating-day/operating-clock.service';
import { handoverDoneAt, type RotationOverlay } from '@syncdrive/dispatch-rotation-core';

const NEVER = '9999-12-31';

/**
 * 派遣讀輪替結果的唯一入口。只讀已確認與已完成的項目：
 * 待確認、略過、中止的項目對計畫沒有任何影響。
 *
 * 加速或重播測試寫入的項目（clock_run 有值）只在同一次測試裡採用；正式營運一律不採用（BUG-065：
 * 12-05 加速測試預先寫好 12-06～12-12「已完成」的輪替，12-12 正式營運照著換了車，跟車實際的位置對不上）。
 */
@Injectable()
export class RotationOverlayStore {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly clock: OperatingClockService,
  ) {}

  async overlaysUntil(day: string): Promise<RotationOverlay[]> {
    const rows: Array<{
      status: string;
      operating_day: string;
      effective_day: string;
      outgoing: string;
      incoming: string;
      shunts: RotationOverlay['shunts'];
      cancelled_order_ids: string[];
      changes: Array<{ kind: string; at: number; durationMs?: number }> | null;
    }> = await this.dataSource.query(
      `SELECT status, operating_day, effective_day, outgoing, incoming, shunts, cancelled_order_ids,
              shunt_order->'changes' AS changes
       FROM vehicle_rotation_items
       WHERE status IN ('confirmed', 'done', 'aborted') AND operating_day <= $1
         AND (clock_run IS NULL OR clock_run = $2::text)
       ORDER BY confirmed_at ASC, created_at ASC`,
      [day, this.clock.testRun()],
    );
    return rows.map((row) => {
      // 中止的輪替不對調，只留下「已由輪替補發」的任務不要再由派遣發一次
      if (row.status === 'aborted') {
        return {
          operatingDay: row.operating_day,
          effectiveDay: NEVER,
          outgoing: row.outgoing,
          incoming: row.incoming,
          handoverAt: null,
          shunts: [],
          cancelledOrderIds: row.cancelled_order_ids,
        };
      }
      // 計畫裡只放第一段接替調車；回場要等接替車到位，由輪替監看依現場狀況下單
      // 對調從調車單上換手完成的時刻起算（排定的時刻，不隨現場重發移動，計畫才不會一直變）
      return {
        operatingDay: row.operating_day,
        effectiveDay: row.effective_day,
        outgoing: row.outgoing,
        incoming: row.incoming,
        handoverAt: handoverDoneAt(row.changes),
        shunts: row.shunts.slice(0, 1),
        cancelledOrderIds: row.cancelled_order_ids,
      };
    });
  }
}
