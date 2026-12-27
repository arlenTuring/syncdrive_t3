// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  plans: vi.fn(),
  status: vi.fn(),
  map: vi.fn(),
  execute: vi.fn(),
}));

vi.mock("../access-control/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" }, can: () => true, require: () => true }) }));
vi.mock("./api", () => ({
  fetchDegradedOperationPlans: api.plans,
  fetchDegradedOperationStatus: api.status,
  fetchActiveMapId: api.map,
  executeDegradedOperation: api.execute,
  fetchDegradedOperationPlan: vi.fn(),
  createDegradedOperationPlan: vi.fn(),
  updateDegradedOperationPlan: vi.fn(),
  deleteDegradedOperationPlan: vi.fn(),
}));
vi.mock("../dashboard/elements/MapPlatformLayer", () => ({
  MapPlatformLayer: () => <div>map</div>,
}));
vi.mock("../dashboard/context/VehicleFleetMqttContext", () => ({
  VehicleFleetMqttProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import { DegradedOperationPage } from "./DegradedOperationPage";

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

describe("DegradedOperationPage states", () => {
  let root: Root;

  beforeEach(() => {
    document.body.innerHTML = '<div id="root"></div>';
    root = createRoot(document.getElementById("root")!);
    api.status.mockResolvedValue({
      mode: "normal",
      updated_at: 1,
      source: "system_settings",
    });
    api.map.mockResolvedValue("map-test");
  });

  afterEach(() => act(() => root.unmount()));

  async function render() {
    await act(async () => {
      root.render(<DegradedOperationPage />);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    return document.body.textContent ?? "";
  }

  it("does not present an API failure as an empty plan list", async () => {
    api.plans.mockRejectedValueOnce(new Error("offline"));
    const failed = await render();
    expect(failed).toContain("Total —");
    expect(failed).toContain("降級計畫載入失敗");
    expect(failed).not.toContain("無計畫");
  });

  it("renders persisted active execution truthfully without invented impact values", async () => {
    api.plans.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 100,
    });
    api.status.mockResolvedValue({
      mode: "degraded",
      pending: null,
      operating_now: 120_000,
      real_now: 120_000,
      updated_at: 1,
      source: "system_settings",
      active_execution: {
        execution_id: "execution-1",
        source_plan_id: null,
        name: "測試降級",
        description: "測試內容",
        level: 3,
        speed_limit_kmh: 30,
        operator_id: "tester",
        execution_status: "active",
        control_status: "not_dispatched",
        command_tracking: [],
        schedule_mode: "immediate",
        scheduled_for_operating: null,
        scheduled_timezone: "Asia/Taipei",
        started_at_operating: "60000",
        started_at_real: "60000",
        ended_at_operating: null,
        ended_at_real: null,
        restore_speed_limit_kmh: 40,
        restore_checks: null,
        error_reason: null,
        version: 1,
        created_at: "60000",
        updated_at: "60000",
        message: "",
      },
    });
    const rendered = await render();
    expect(rendered).toContain("降級運轉中　Level 3");
    expect(rendered).toContain("持續時間 00:01:00");
    expect(rendered).toContain("未下發車端速限");
    expect(rendered).toContain("運能損失—%");
    expect(rendered).toContain("影響班次—");
    expect(rendered).not.toContain("21");
    // 降級中只顯示影響範圍，不再有切換按鈕或計畫清單
    expect(rendered).not.toContain("降級計畫清單");
    expect(document.querySelectorAll('img[src="/dowgrade-operation-icons/speed_limit.svg"]').length).toBe(1);
    expect(document.querySelectorAll('img[src="/dowgrade-operation-icons/capacity-loss.svg"]').length).toBe(1);
    expect(document.querySelectorAll('img[src="/dowgrade-operation-icons/affect-shifts.svg"]').length).toBe(1);
  });

  it("shows only the plan list when not degraded, with no tab buttons", async () => {
    api.plans.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 100 });
    api.status.mockResolvedValue({
      mode: "normal",
      pending: null,
      active_execution: null,
      operating_now: 1,
      real_now: 1,
      updated_at: 1,
      source: "system_settings",
    });
    const rendered = await render();
    expect(rendered).toContain("降級計畫清單");
    expect(rendered).not.toContain("降級影響範圍");
  });

  it("does not let anyone start degraded mode while the backend keeps it closed", async () => {
    api.plans.mockResolvedValue({
      items: [{ id: "p1", name: "計畫一", description: "", level: 2, speed_limit_kmh: 20 }],
      total: 1, page: 1, page_size: 100,
    });
    api.status.mockResolvedValue({
      start_enabled: false, mode: "normal", pending: null, active_execution: null,
      operating_now: 1, real_now: 1, updated_at: 1, source: "system_settings",
    });
    expect(await render()).toContain("尚未開放啟動");
    const buttons = [...document.querySelectorAll("button")];
    for (const label of ["執行降級", "計畫一"]) {
      expect(buttons.find((button) => button.textContent?.includes(label))?.disabled).toBe(true);
    }
  });

  it("keeps the plan list for a pending reservation and does not present it as degraded", async () => {
    api.plans.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 100 });
    api.status.mockResolvedValue({
      mode: "normal",
      active_execution: null,
      pending: {
        execution_id: "pending-1",
        name: "預約降級",
        level: 2,
        speed_limit_kmh: 20,
        execution_status: "scheduled",
        scheduled_for_operating: String(Date.parse("2026-10-10T02:30:00Z")),
        version: 1,
      },
      operating_now: 1,
      real_now: 1,
      updated_at: 1,
      source: "system_settings",
    });
    const rendered = await render();
    expect(rendered).toContain("降級計畫清單");
    expect(rendered).toContain("待執行：預約降級");
    expect(rendered).not.toContain("降級影響範圍");
    expect(rendered).not.toContain("降級運轉中");
  });

  it("reports an unknown state instead of pretending to be normal when status fails", async () => {
    api.plans.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 100 });
    api.status.mockRejectedValue(new Error("status offline"));
    const rendered = await render();
    expect(rendered).toContain("營運狀態未知");
    expect(rendered).not.toContain("正常營運中");
    expect(rendered).not.toContain("降級計畫清單");
  });
});
