import { DatasourceService } from './datasource.service';

describe('通用查詢的開頭檢查（BUG-093）', () => {
  const service = Object.create(DatasourceService.prototype) as DatasourceService;
  const firstWord = (sql: string) =>
    service.runQuery(sql).then(
      () => 'passed',
      (error: Error) => error.message,
    );

  it('開頭是註解的 SELECT／WITH 不會被當成非查詢', async () => {
    // 過了開頭檢查之後會去連資料庫；這裡只看有沒有被「只允許 SELECT」擋下
    for (const sql of ['-- 說明\nWITH x AS (SELECT 1) SELECT * FROM x', '/* 說明 */ SELECT 1', '\n  -- a\n  -- b\nSELECT 1']) {
      expect(await firstWord(sql)).not.toBe('只允許 SELECT 查詢');
    }
  });

  it('註解後面不是查詢仍然擋下', async () => {
    expect(await firstWord('-- SELECT\nDELETE FROM vehicles')).toBe('只允許 SELECT 查詢');
    expect(await firstWord('/* SELECT */ UPDATE vehicles SET name = 1')).toBe('只允許 SELECT 查詢');
  });
});
