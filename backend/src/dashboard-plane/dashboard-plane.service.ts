import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { DatasourceInvalidationService } from '../events/datasource-invalidation.service';

/** 版面存檔的失效標籤（前端 useDashboardEditor 收到就重新讀取版面） */
export const DASHBOARD_PLANES_TAG = 'table:dashboard_planes';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  DashboardPlane,
  DashboardViewportMode,
} from '../database/entities/dashboard-plane.entity';
import { ModuleDashboardPage } from '../database/entities/module-dashboard-page.entity';

/**
 * 營運全景圖台版面與模組頁面對應
 * （TP13C §1.4 介面資源 · dashboard_planes、module_dashboard_pages）。
 *
 * <strong>為什麼要有這一支。</strong>版面原本只存在瀏覽器
 * <code>localStorage['syncdrive_dashboard_planes']</code>：換一台電腦或清一次快取就
 * 沒了，匯入匯出也只是讀寫本機 JSON，沒有任何伺服器端版本紀錄。模組頁面對應更是
 * <strong>系統配置而非個人偏好</strong>——管理者設定好之後，所有操作人員看到的模組
 * 頁面必須一致。
 *
 * <strong>版面以 planeId 為單位整份取放。</strong>元件樹的結構隨元件型別擴充，
 * 對它做關聯查詢只會把 schema 綁死在今天的元件型別上；整包 jsonb 存取則讓元件
 * 怎麼演進都不必動資料庫。
 */
export type DashboardPlanePayload = {
  planeId: string;
  name: string;
  width: number;
  height: number;
  viewportMode?: string | null;
  elements: unknown;
  isTemplate?: boolean | null;
  updatedBy?: string | null;
  /** 這張儀表板自己的資料設定；沒送（舊版前端）就保留原值，不清空 */
  dataSettings?: { sourceMap?: Record<string, string> } | null;
};

const SOURCE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

/** 只接受 { sourceMap: { 來源 ID: 定義 ID } }；其他欄位一律丟掉，避免夾帶帳密或任意資料 */
export function normalizeDataSettings(
  value: unknown,
): { sourceMap: Record<string, string> } | null {
  if (value == null) return null;
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestException('dataSettings 格式錯誤');
  }
  const raw = (value as { sourceMap?: unknown }).sourceMap ?? {};
  if (typeof raw !== 'object' || Array.isArray(raw) || raw === null) {
    throw new BadRequestException('dataSettings.sourceMap 格式錯誤');
  }
  const sourceMap: Record<string, string> = {};
  for (const [from, to] of Object.entries(raw as Record<string, unknown>)) {
    if (!SOURCE_ID.test(from) || typeof to !== 'string' || !SOURCE_ID.test(to)) {
      throw new BadRequestException(`dataSettings.sourceMap 的 ${from} 不是合法的資料來源 ID`);
    }
    if (from !== to) sourceMap[from] = to;
  }
  return { sourceMap };
}

export type ModuleDashboardPagePayload = {
  /** 前端的頁面識別碼；不是 uuid，存進 pageKey 而不是主鍵 */
  id?: string;
  moduleId: string;
  label: string;
  planeId: string;
  sortOrder?: number | null;
};

const PLANE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const PLANE_NAME_MAX = 100;
const PLANE_SIZE_MIN = 100;
const PLANE_SIZE_MAX = 20_000;
const PLANE_ELEMENTS_MAX_BYTES = 5 * 1024 * 1024;

/**
 * 版面內容檢查（BUG-043）。原本名稱 500 字、寬 -100、高 0、元件填文字、顯示模式亂填都照存，
 * 清單出現「-100 x 0」。有送的欄位不合理就整份不存，回 400 並列出原因。
 */
export function dashboardPlaneErrors(item: Partial<DashboardPlanePayload> | null | undefined, label = '版面'): string[] {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return [`${label}格式不正確`];
  const errors: string[] = [];
  const id = typeof item.planeId === 'string' ? item.planeId.trim() : '';
  if (!PLANE_ID.test(id)) errors.push(`${label}的 ID 只能用英數、點、底線、冒號、連字號，最多 128 字`);
  if (typeof item.name !== 'string' || !item.name.trim()) errors.push(`${label}名稱不可空白`);
  else if (item.name.trim().length > PLANE_NAME_MAX) errors.push(`${label}名稱最多 ${PLANE_NAME_MAX} 字`);
  for (const [key, text] of [['width', '寬'], ['height', '高']] as const) {
    const value = item[key];
    if (value === undefined) continue;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < PLANE_SIZE_MIN || value > PLANE_SIZE_MAX) {
      errors.push(`${label}${text}度要是 ${PLANE_SIZE_MIN}～${PLANE_SIZE_MAX} 的數字`);
    }
  }
  if (item.viewportMode != null && !Object.values(DashboardViewportMode).includes(item.viewportMode as DashboardViewportMode)) {
    errors.push(`${label}顯示模式只能是 ${Object.values(DashboardViewportMode).join('、')}`);
  }
  if (item.elements !== undefined) {
    if (!Array.isArray(item.elements)) errors.push(`${label}元件要是清單`);
    else if (Buffer.byteLength(JSON.stringify(item.elements)) > PLANE_ELEMENTS_MAX_BYTES) errors.push(`${label}元件資料超過 5 MB`);
  }
  if (item.isTemplate != null && typeof item.isTemplate !== 'boolean') errors.push(`${label}的樣板設定要是是或否`);
  return errors;
}

function assertPlane(item: Partial<DashboardPlanePayload> | null | undefined, label?: string): void {
  const errors = dashboardPlaneErrors(item, label);
  if (errors.length > 0) throw new BadRequestException(errors);
}

/** 鍵排序後的 JSON；jsonb 會重排鍵，比對內容不能被鍵順序騙 */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value as Record<string, unknown>).sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson((value as Record<string, unknown>)[key])}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

function toViewportMode(value?: string | null): DashboardViewportMode {
  return value === DashboardViewportMode.FIT_WIDTH
    ? DashboardViewportMode.FIT_WIDTH
    : DashboardViewportMode.FIXED_SCALE;
}

@Injectable()
export class DashboardPlaneService {
  constructor(
    @InjectRepository(DashboardPlane)
    private readonly planes: Repository<DashboardPlane>,
    @InjectRepository(ModuleDashboardPage)
    private readonly pages: Repository<ModuleDashboardPage>,
    @Optional() private readonly invalidation?: DatasourceInvalidationService,
  ) {}

  /** 版面存檔後通知所有開著的頁面重新讀取（其他帳號、其他瀏覽器才看得到同一份） */
  private notifyPlanesChanged(reason: string): void {
    this.invalidation?.emit([DASHBOARD_PLANES_TAG], reason);
  }

  async listPlanes(): Promise<DashboardPlane[]> {
    return this.planes.find({ order: { createdAt: 'ASC' } });
  }

  async findPlane(planeId: string): Promise<DashboardPlane> {
    const found = await this.planes.findOne({ where: { planeId } });
    if (!found) throw new NotFoundException(`找不到圖台版面：${planeId}`);
    return found;
  }

  /** 單份 upsert；資料升級或樣板匯入不得為了改一份版面刪掉其他版面。 */
  async savePlane(item: DashboardPlanePayload & { expectedVersion?: number | null }): Promise<DashboardPlane> {
    assertPlane(item);
    const key = item.planeId.trim();
    const now = Date.now();
    const prior = await this.planes.findOne({ where: { planeId: key } });
    // 樂觀鎖：送出時依據的版本跟資料庫不同，代表讀取之後有人存過，不覆蓋
    if (item.expectedVersion != null && prior && prior.version !== item.expectedVersion) {
      throw new ConflictException(
        `版面 ${key} 已被更新（目前版本 ${prior.version}，送出時依據 ${item.expectedVersion}），請重新讀取後再存`,
      );
    }
    const row = prior ?? this.planes.create({ planeId: key, createdAt: now });
    row.name = item.name.trim();
    row.width = Math.round(item.width ?? 1920);
    row.height = Math.round(item.height ?? 1080);
    row.viewportMode = toViewportMode(item.viewportMode);
    row.elements = item.elements ?? [];
    if (item.dataSettings !== undefined) row.dataSettings = normalizeDataSettings(item.dataSettings);
    row.isTemplate = item.isTemplate ?? false;
    row.version = prior ? (prior.version ?? 0) + 1 : 1;
    row.updatedBy = item.updatedBy ?? undefined!;
    row.updatedAt = now;
    const saved = await this.planes.save(row);
    this.notifyPlanesChanged('dashboard_plane_saved');
    return saved;
  }

  /**
   * 整批覆寫版面清單。
   *
   * 圖台編輯器在畫面上操作的是一整份版面清單（新增、刪除、改名、改元件樹都在同一
   * 個 state），逐筆 PATCH 會逼前端自己追蹤哪一份變了，刪除尤其容易漏同步。版面
   * 數量是個位數到數十，整批寫入成本可以忽略。
   */
  async replacePlanes(
    items: (DashboardPlanePayload & { expectedVersion?: number | null })[],
    updatedBy?: string,
    knownIds?: string[] | null,
  ): Promise<DashboardPlane[]> {
    if (!Array.isArray(items)) throw new BadRequestException('版面清單格式不正確');
    // 整批覆寫送空清單等於全部刪除；儀表板至少要留一個版面（BUG-043）
    if (items.length === 0) throw new BadRequestException('至少要保留一個版面；要刪除版面請在編輯器裡逐一刪除');
    const errors = items.flatMap((item, index) => dashboardPlaneErrors(item, `第 ${index + 1} 個版面`));
    const ids = items.map((item) => String(item?.planeId ?? '').trim());
    if (new Set(ids).size !== ids.length) errors.push('版面 ID 不可重複');
    if (errors.length > 0) throw new BadRequestException(errors);
    const now = Date.now();
    const keys = ids;
    const existing = keys.length
      ? await this.planes.find({ where: { planeId: In(keys) } })
      : [];
    const byKey = new Map(existing.map((row) => [row.planeId, row]));

    /**
     * 同時編輯保護（BUG-075、BUG-050）。新版前端會帶 knownIds（上次從伺服器讀到的版面）
     * 與每份的 expectedVersion：
     * - 版本不同＝讀取之後有人存過，整批不存；
     * - 伺服器已有、但前端沒讀過的版面＝別人剛新增的，不拿這份蓋掉；
     * - 只刪除前端讀過、這次沒送的版面，別人剛新增的不會被刪。
     * 沒帶 knownIds 的舊呼叫端維持原本整批覆寫語意。
     */
    const known = Array.isArray(knownIds) ? new Set(knownIds.map((id) => String(id).trim())) : null;
    if (known) {
      for (const item of items) {
        const key = item.planeId.trim();
        const prior = byKey.get(key);
        if (!prior) continue;
        const stale = !known.has(key)
          || (item.expectedVersion != null && prior.version !== item.expectedVersion);
        if (stale) {
          throw new ConflictException(`版面「${prior.name}」已被其他人修改，請重新整理後再改（你這次的修改沒有存）`);
        }
      }
    }

    const saved: DashboardPlane[] = [];
    for (const item of items) {
      const key = item.planeId?.trim();
      if (!key) continue;
      const prior = byKey.get(key);
      // 內容沒變就不升版本：整批存時沒動到的版面，不會讓另一個正在改它的人被擋
      const nextDataSettings = item.dataSettings !== undefined ? normalizeDataSettings(item.dataSettings) : prior?.dataSettings;
      if (prior
        && prior.name === item.name.trim()
        && prior.width === Math.round(item.width ?? 1920)
        && prior.height === Math.round(item.height ?? 1080)
        && prior.viewportMode === toViewportMode(item.viewportMode)
        && prior.isTemplate === (item.isTemplate ?? false)
        && stableJson(prior.elements) === stableJson(item.elements ?? [])
        && stableJson(prior.dataSettings ?? null) === stableJson(nextDataSettings ?? null)) {
        saved.push(prior);
        continue;
      }
      const row = prior ?? this.planes.create({ planeId: key, createdAt: now });
      row.name = item.name.trim();
      row.width = Math.round(item.width ?? 1920);
      row.height = Math.round(item.height ?? 1080);
      row.viewportMode = toViewportMode(item.viewportMode);
      row.elements = item.elements ?? [];
      if (item.dataSettings !== undefined) row.dataSettings = normalizeDataSettings(item.dataSettings);
      row.isTemplate = item.isTemplate ?? false;
      // 版本由伺服器遞增，前端不必自己維護
      row.version = prior ? (prior.version ?? 0) + 1 : 1;
      row.updatedBy = item.updatedBy ?? updatedBy ?? undefined!;
      row.updatedAt = now;
      saved.push(await this.planes.save(row));
    }

    // 這一批沒提到的，代表在編輯器裡被刪掉了
    const keep = saved.map((row) => row.planeId);
    const all = await this.planes.find();
    const removable = all.filter((row) => !keep.includes(row.planeId) && (!known || known.has(row.planeId)));
    if (removable.length > 0) await this.planes.remove(removable);

    this.notifyPlanesChanged('dashboard_planes_replaced');
    return this.listPlanes();
  }

  async listPages(moduleId?: string): Promise<ModuleDashboardPage[]> {
    return this.pages.find({
      where: moduleId ? { moduleId, isActive: true } : { isActive: true },
      order: { moduleId: 'ASC', sortOrder: 'ASC', createdAt: 'ASC' },
    });
  }

  /** 模組頁面對應同樣整批覆寫——它是一份設定清單，語意與版面一致 */
  async replacePages(
    items: ModuleDashboardPagePayload[],
    updatedBy?: string,
  ): Promise<ModuleDashboardPage[]> {
    const now = Date.now();
    /**
     * <strong>先存後刪，不要先 clear() 再插入。</strong>
     *
     * 先前是 <code>clear()</code>（TRUNCATE）之後重新插入：中途只要有一筆失敗，
     * 整份模組頁面對應就全沒了，而且那是無法從伺服器端復原的——它本來就是這裡的
     * 唯一真相。改成與版面、載具定義同一套順序：先依 pageKey 建立或更新，全部成功
     * 之後才刪掉這一批沒提到的那些。
     */
    const existing = await this.pages.find();
    const byKey = new Map(existing.map((row) => [row.pageKey, row]));

    const saved: ModuleDashboardPage[] = [];
    let order = 0;
    for (const item of items) {
      if (!item.moduleId?.trim() || !item.planeId?.trim()) continue;
      const key = item.id?.trim() || `mdp-${now.toString(36)}-${order}`;
      const prior = byKey.get(key);
      const row =
        prior ??
        this.pages.create({
          pageKey: key,
          createdAt: now,
          createdBy: updatedBy,
        });
      row.moduleId = item.moduleId.trim();
      row.label = item.label ?? '';
      row.planeId = item.planeId.trim();
      row.sortOrder = item.sortOrder ?? order;
      row.isActive = true;
      row.updatedAt = now;
      order += 1;
      saved.push(await this.pages.save(row));
    }

    const keep = saved.map((row) => row.pageKey);
    const removable = existing.filter((row) => !keep.includes(row.pageKey));
    if (removable.length > 0) await this.pages.remove(removable);

    return this.listPages();
  }
}
