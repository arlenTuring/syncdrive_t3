import assert from 'node:assert/strict';
import { test } from 'node:test';
import { serverText } from './serverText';

test('英文介面把後端檢查文字換成英文，中文介面不動', () => {
  const samples = [
    'tcp 22 對外聆聽',
    '外部連不到 tcp 5432',
    '移除容器 2、資料卷 0、映像 2',
    '入口 8080 埠',
    '模擬器已收下主系統圖資：map_1112（16 站、16 條路線）',
    '移除 80、3100、8883、8080、更新代理埠的放行規則（保留 SSH 22）',
    '43.8 GB（至少 1 GB）',
    'MQTT 8883 TLS 收發（PMS99 憑證）',
  ];
  for (const s of samples) {
    const out = serverText(s, 'en-US');
    assert.doesNotMatch(out, /[\u4e00-\u9fff]/, `${s} → ${out}`);
  }
  assert.equal(serverText('移除容器 2、資料卷 0、映像 2', 'en-US'), 'Removed containers 2, volumes 0, images 2');
  assert.equal(serverText('tcp 22 對外聆聽', 'zh-TW'), 'tcp 22 對外聆聽');
});
