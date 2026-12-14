import { BadRequestException, ConflictException } from '@nestjs/common';
import { DashboardPlaneService, dashboardPlaneErrors } from './dashboard-plane.service';

describe('儀表板版面檢查（BUG-043、BUG-050）', () => {
  it('名稱過長、寬高不合理、元件不是清單、顯示模式亂填都擋下', () => {
    const errors = dashboardPlaneErrors({ planeId: 'p1', name: 'x'.repeat(500), width: -100, height: 0, elements: 'text', viewportMode: 'weird', isTemplate: false });
    expect(errors).toHaveLength(5);
    expect(dashboardPlaneErrors({ planeId: 'p1', name: '正常', width: 1920, height: 1080, elements: [] })).toEqual([]);
  });

  function serviceWith(rows: Array<Record<string, unknown>>) {
    const repo = {
      find: jest.fn(async () => rows),
      findOne: jest.fn(),
      create: jest.fn((v) => ({ ...v })),
      save: jest.fn(async (v) => v),
      remove: jest.fn(async () => undefined),
    };
    return { repo, service: new DashboardPlaneService(repo as never, {} as never) };
  }
  const row = (planeId: string, version: number) => ({ planeId, name: planeId, width: 1000, height: 340, viewportMode: 'fixed-scale', elements: [], isTemplate: false, dataSettings: null, version });

  it('整批送空清單不會全部刪除', async () => {
    const { service, repo } = serviceWith([row('a', 1)]);
    await expect(service.replacePlanes([])).rejects.toBeInstanceOf(BadRequestException);
    expect(repo.remove).not.toHaveBeenCalled();
  });

  it('版本不同、或伺服器上有沒讀過的同名版面，整批不存', async () => {
    const { service, repo } = serviceWith([row('a', 2)]);
    const item = { planeId: 'a', name: 'a 改', width: 1000, height: 340, elements: [] };
    await expect(service.replacePlanes([{ ...item, expectedVersion: 1 }], undefined, ['a'])).rejects.toBeInstanceOf(ConflictException);
    await expect(service.replacePlanes([item], undefined, [])).rejects.toBeInstanceOf(ConflictException);
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('只刪讀過的版面；內容沒變的不升版本', async () => {
    const { service, repo } = serviceWith([row('a', 1), row('b', 1), row('c', 1)]);
    await service.replacePlanes([{ planeId: 'a', name: 'a', width: 1000, height: 340, elements: [], expectedVersion: 1 }], undefined, ['a', 'b']);
    expect(repo.save).not.toHaveBeenCalled();
    const removed = (repo.remove.mock.calls[0][0] as Array<{ planeId: string }>).map((r) => r.planeId);
    expect(removed).toEqual(['b']);
  });
});
