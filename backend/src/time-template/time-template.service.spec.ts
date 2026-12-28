import { ConflictException } from '@nestjs/common';
import { TimeTemplateService } from './time-template.service';

function setup(rows: Array<{ id: string; name: string }>) {
  const repo = {
    count: ({ where }: { where: { name: string } }) => Promise.resolve(rows.filter((r) => r.name === where.name).length),
    findOne: ({ where }: { where: { id: string } }) => Promise.resolve(rows.find((r) => r.id === where.id) ?? null),
    create: (row: unknown) => row,
    save: (row: { id: string; name: string }) => {
      if (!rows.includes(row)) rows.push(row);
      return Promise.resolve(row);
    },
  };
  return new TimeTemplateService(repo as never);
}

describe('時間模板名稱不可重複', () => {
  it('新增、改名撞到別份時擋下（前後空白不算不同名）', async () => {
    const service = setup([{ id: 'A', name: '平日' }, { id: 'B', name: '假日' }]);
    await expect(service.createDraft({ name: ' 平日 ' })).rejects.toBeInstanceOf(ConflictException);
    await expect(service.updateDraft('B', { name: '平日' })).rejects.toThrow('時間模板名稱「平日」已經有人用了');
    await expect(service.createDraft({ name: '連假' })).resolves.toMatchObject({ name: '連假' });
  });

  it('未命名草稿可以有多份；以前就重名的模板不改名仍能存內容', async () => {
    const service = setup([{ id: 'A', name: '平日' }, { id: 'B', name: '平日' }]);
    await service.createDraft({ name: '' });
    await expect(service.createDraft({ name: '' })).resolves.toBeDefined();
    await expect(service.updateDraft('B', { name: '平日' })).resolves.toMatchObject({ name: '平日' });
  });

  it('複製會自動換名', async () => {
    const service = setup([{ id: 'A', name: '平日' }]);
    expect((await service.duplicateAsNewDraft('A')).name).toBe('平日（複製）');
    expect((await service.duplicateAsNewDraft('A')).name).toBe('平日（複製 2）');
  });
});
