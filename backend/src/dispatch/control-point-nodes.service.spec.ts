import { controlPointSignature } from '@syncdrive/schedule-engine-core';
import { OrderStatus } from '../database/entities/operation-order.entity';
import { ControlPointNodesService } from './control-point-nodes.service';
import type { PlannedDispatch } from './dispatch.plan';

/** X ──C1── 單線 ──C2── Y：去回各 1000 公尺、100 秒，400～600 公尺共用一條軌道 */
const node = (id: string) => ({ id, kind: 'docking', label: id, stationId: id, x: 0, y: 0, color: '#000000' });
const edge = (from: string, to: string) => ({
  id: `${from}>${to}`, fromNodeId: from, toNodeId: to, minTravelTimeSeconds: 80, avgTravelTimeSeconds: 100, distanceMeters: null,
});
const leg = (from: string, to: string, code: string) => ({
  stationIds: [from, to], nodeIds: [from, to], lengthMeters: 1000, fromYard: false, toYard: false,
  startCode: null, points: [{ code, atMeters: 398 }],
});
const wait = { holdMeters: 398, fromMeters: 400, otherFromMeters: 400, otherClearMeters: 610 };

function mapDocument() {
  const areas: unknown[] = [];
  const routes: unknown[] = [];
  const pointTopology: Record<string, any> = { version: 1, nodes: [node('X'), node('Y')], edges: [edge('X', 'Y'), edge('Y', 'X')] };
  pointTopology.controlPoints = {
    signature: controlPointSignature(areas as never, routes as never, pointTopology as never),
    legs: [leg('X', 'Y', 'C1'), leg('Y', 'X', 'C2')],
    conflicts: [{ leg: 0, other: 1, ...wait }, { leg: 1, other: 0, ...wait }],
  };
  return { areas, routes, pointTopology };
}

const T = Date.UTC(2026, 11, 26, 4);
const trip = (orderId: string, vehicleCode: string, from: string, to: string, at: number, kind = 'passenger') =>
  ({
    orderId, vehicleCode, kind, departAt: T + at * 1000, arriveAt: T + (at + 100) * 1000, origin: { id: from }, destination: { id: to },
    stations: [
      { stationId: from, arriveAt: null, departAt: T + at * 1000 },
      { stationId: to, arriveAt: T + (at + 100) * 1000, departAt: null },
    ],
  }) as unknown as PlannedDispatch;

function build({ disabled = false, map = mapDocument(), rows = [] as unknown[] } = {}) {
  const maps = {
    getPublishedMapLibrary: jest.fn(() => ({ mapDocument: map })),
    getActivePublishedMapLibrary: jest.fn(() => ({ mapDocument: map })),
  };
  const settings = { get: jest.fn().mockResolvedValue({ globalParams: { controlPointsDisabled: disabled } }) };
  return new ControlPointNodesService(maps as never, settings as never, { find: jest.fn().mockResolvedValue(rows) } as never);
}

describe('ControlPointNodesService', () => {
  const a = trip('a', 'V1', 'X', 'Y', 0);
  const b = trip('b', 'V2', 'Y', 'X', 10);

  it('後到的單寫明等哪一張、等它開過幾公尺；不用等的單也有結果', async () => {
    const nodes = await build().nodesFor([a, b], [a, b], 'map-1');
    expect(nodes.get('a')).toEqual([{ code: 'C1', at_m: 398, not_before: T + 39_800, after: [] }]);
    expect(nodes.get('b')).toEqual([{ code: 'C2', at_m: 398, not_before: T + 49_800, after: [{ order_id: 'a', past_m: 610 }] }]);
  });

  it('要等的單已經結束：不寫進去', async () => {
    const nodes = await build({ rows: [{ id: 'a', status: OrderStatus.END, payload: { nodes: [] } }] }).nodesFor([b], [a, b], null);
    expect(nodes.get('b')![0]!.after).toEqual([]);
  });

  it('要等的單過了 330 秒還沒發、或是三小時以前的：不寫進去', async () => {
    const after = async (seconds: number, rows: unknown[] = []) => {
      const late = trip('late', 'V2', 'Y', 'X', seconds);
      return (await build({ rows }).nodesFor([late], [a, late], null)).get('late')![0]!.after.length;
    };
    expect(await after(320)).toBe(1);
    expect(await after(340)).toBe(0);
    const running = [{ id: 'a', status: OrderStatus.PROCESSING, payload: { nodes: [] } }];
    expect(await after(340, running)).toBe(1);
    expect(await after(3 * 3600, running)).toBe(0);
  });

  it('整備作業不走軌道，不帶控制點', async () => {
    const work = trip('w', 'V3', 'X', 'X', 0, 'maintenance');
    expect((await build().nodesFor([work], [a, b, work], 'map-1')).size).toBe(0);
  });

  it('系統設定停用控制點：全部不帶', async () => {
    expect((await build({ disabled: true }).nodesFor([a, b], [a, b], 'map-1')).size).toBe(0);
  });

  it('規劃完又改過秒數、或沒規劃過：全部不帶', async () => {
    const changed = mapDocument();
    changed.pointTopology.edges[0].avgTravelTimeSeconds = 90;
    expect((await build({ map: changed }).nodesFor([a, b], [a, b], 'map-1')).size).toBe(0);
    const never = mapDocument();
    delete never.pointTopology.controlPoints;
    expect((await build({ map: never }).nodesFor([a, b], [a, b], 'map-1')).size).toBe(0);
  });
});
