import { mapDocumentShapeErrors } from './map.service';

describe('地圖內容基本結構檢查（BUG-046）', () => {
  it('沒帶內容、areas 不是清單、nodes 填文字都擋下', () => {
    expect(mapDocumentShapeErrors(undefined)).toHaveLength(1);
    expect(mapDocumentShapeErrors({ areas: 'x' })).toContain('地圖內容缺少 areas 清單');
    expect(mapDocumentShapeErrors({ areas: [], nodes: 'text' })).toContain('地圖內容的 nodes 要是清單');
  });

  it('目前的圖資格式照樣通過', () => {
    expect(mapDocumentShapeErrors({ schemaVersion: 1, mapId: 'm', areas: [], routes: [], routeGroups: [], visibleRouteIds: [], pixelSize: { w: 1 }, pointTopology: {} })).toEqual([]);
  });
});
