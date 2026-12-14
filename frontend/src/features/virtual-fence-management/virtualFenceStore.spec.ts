// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadVirtualFences } from './virtualFenceStore';
import { VIRTUAL_FENCE_KIND, VIRTUAL_FENCE_PURPOSE } from './types';

const fence = (id: string, name: string) => ({
  kind: VIRTUAL_FENCE_KIND,
  purpose: VIRTUAL_FENCE_PURPOSE,
  id,
  mapId: 'map-1',
  name,
  enabled: true,
  coverage: [],
  vertices: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }],
  enterBehaviors: [],
  leaveBehaviors: [],
  speedLimitKmh: null,
  updatedAt: 1,
});

function respond(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('虛擬圍籬存在後端（BUG-002）', () => {
  it('舊版存在瀏覽器的圍籬，系統沒有的會上傳，成功後刪掉本機資料', async () => {
    localStorage.setItem(
      'syncdrive_vtms_virtual_fences:map-1',
      JSON.stringify({ version: 2, mapId: 'map-1', fences: [fence('vf-old-aaa', '舊圍籬'), fence('vf-both-bbb', '兩邊都有')] }),
    );
    const calls: Array<{ url: string; method: string }> = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? 'GET' });
      if (!init?.method) return respond({ items: [fence('vf-both-bbb', '兩邊都有')] });
      const body = JSON.parse(String(init.body)) as { fence: ReturnType<typeof fence> };
      return respond({ fence: body.fence, created: true });
    }));

    const result = await loadVirtualFences('map-1', []);

    expect(result.uploaded).toBe(1);
    expect(result.pending).toBe(0);
    expect(result.fences.map((f) => f.id).sort()).toEqual(['vf-both-bbb', 'vf-old-aaa']);
    expect(calls.filter((c) => c.method === 'PUT').map((c) => c.url)).toEqual(['/syncdrive-api/virtual-fences/vf-old-aaa']);
    expect(localStorage.getItem('syncdrive_vtms_virtual_fences:map-1')).toBeNull();
  });

  it('沒有新增權限時，舊資料留在本機、不顯示成系統資料', async () => {
    localStorage.setItem(
      'syncdrive_vtms_virtual_fences:map-1',
      JSON.stringify({ version: 2, mapId: 'map-1', fences: [fence('vf-old-aaa', '舊圍籬')] }),
    );
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method ? respond({ message: '沒有新增圍籬的權限' }, 403) : respond({ items: [] })));

    const result = await loadVirtualFences('map-1', []);

    expect(result.fences).toEqual([]);
    expect(result.pending).toBe(1);
    expect(localStorage.getItem('syncdrive_vtms_virtual_fences:map-1')).not.toBeNull();
  });
});
