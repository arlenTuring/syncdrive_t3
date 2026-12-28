import { assertDraftContent, draftNameErrors, timeTemplateBodyErrors } from '../common/draft-content-check';
import { assertRevision, hasExpectedRevision, staleRevision } from '../common/revision';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  TimeTemplate,
  TimeTemplateUsageStatus,
} from '../database/entities/time-template.entity';
import { freeCopyName } from '../common/copy-name';
import {
  toTimeTemplateListItem,
  type TimeTemplateListItem,
} from './time-template-list.util';

export type ListTimeTemplatesQuery = {
  keyword?: string;
  page?: number;
  page_size?: number;
};

export type CreateTimeTemplateDraftInput = {
  name: string;
  body?: Record<string, unknown>;
};

export type UpdateTimeTemplateDraftInput = {
  name: string;
  body?: Record<string, unknown>;
  /** 當初讀到的 revision；期間有別人存過就回 409（BUG-075） */
  expectedRevision?: unknown;
};

const UNTITLED_DRAFT_NAME = '未完成的時間模板';

@Injectable()
export class TimeTemplateService {
  constructor(
    @InjectRepository(TimeTemplate)
    private readonly repo: Repository<TimeTemplate>,
  ) {}

  async listTemplates(query: ListTimeTemplatesQuery): Promise<{
    items: TimeTemplateListItem[];
    total: number;
    page: number;
    page_size: number;
  }> {
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.page_size) || 20));

    const qb = this.repo.createQueryBuilder('t');

    const keyword = String(query.keyword ?? '').trim();
    if (keyword) {
      qb.andWhere('(t.template_id ILIKE :kw OR t.name ILIKE :kw)', { kw: `%${keyword}%` });
    }


    qb.orderBy('t.updated_at', 'DESC').addOrderBy('t.created_at', 'DESC');

    const total = await qb.getCount();
    const rows = await qb
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getMany();

    return {
      items: rows.map(toTimeTemplateListItem),
      total,
      page,
      page_size: pageSize,
    };
  }

  async exportTemplates(ids: string[]): Promise<
    Array<{
      template_id: string;
      name: string;
      usage_status: string;
      body: Record<string, unknown>;
      created_at: string;
      updated_at: string;
    }>
  > {
    const uniqueIds = [...new Set(ids.map((id) => String(id).trim()).filter(Boolean))];
    if (uniqueIds.length === 0) return [];

    const rows = await this.repo.find({
      where: { id: In(uniqueIds) },
      order: { updatedAt: 'DESC' },
    });

    return rows.map((row) => ({
      template_id: row.id,
      name: row.name,
      usage_status: row.usageStatus,
      body: row.body ?? {},
      created_at: row.createdAt,
      updated_at: row.updatedAt,
    }));
  }

  async getTemplateById(id: string): Promise<TimeTemplate> {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) {
      throw new NotFoundException(`Time template '${id}' not found`);
    }
    return row;
  }

  async getTemplateDetail(id: string): Promise<{
    revision: string;
    template_id: string;
    name: string;
    usage_status: string;
    body: Record<string, unknown>;
    created_at: string;
    updated_at: string;
  }> {
    const row = await this.getTemplateById(id);
    return {
      revision: String(row.updatedAt ?? ''),
      template_id: row.id,
      name: row.name,
      usage_status: row.usageStatus,
      body: row.body ?? {},
      created_at: row.createdAt,
      updated_at: row.updatedAt,
    };
  }

  async createDraft(input: CreateTimeTemplateDraftInput): Promise<TimeTemplateListItem> {
    const name = this.resolveDraftName(input.name);
    assertDraftContent([...draftNameErrors(input.name), ...timeTemplateBodyErrors(input.body)]);
    await this.assertNameFree(name);

    const now = String(Date.now());
    const row = this.repo.create({
      id: this.generateTemplateId(),
      name,
      usageStatus: TimeTemplateUsageStatus.IDLE,
      body: input.body ?? {},
      createdAt: now,
      updatedAt: now,
    });

    const saved = await this.repo.save(row);
    return toTimeTemplateListItem(saved);
  }

  async updateDraft(id: string, input: UpdateTimeTemplateDraftInput): Promise<TimeTemplateListItem> {
    const name = this.resolveDraftName(input.name);
    assertDraftContent([...draftNameErrors(input.name), ...timeTemplateBodyErrors(input.body)]);

    const row = await this.getTemplateById(id);
    assertRevision(row.updatedAt, input.expectedRevision, '這份時間模板');
    // 名稱沒改就不查：以前已經重名的模板仍可編輯內容
    if (name !== row.name) await this.assertNameFree(name);
    const previous = row.updatedAt;
    row.name = name;
    row.body = input.body ?? {};
    row.updatedAt = String(Math.max(Date.now(), Number(previous ?? 0) + 1));

    if (hasExpectedRevision(input.expectedRevision)) {
      // 比對與寫入同一句 SQL，兩人幾乎同時存時也只有一個成功
      const result = await this.repo.update(
        { id, updatedAt: previous },
        { name: row.name, body: row.body as never, updatedAt: row.updatedAt },
      );
      if (!result.affected) throw staleRevision('這份時間模板');
      return toTimeTemplateListItem(row);
    }
    const saved = await this.repo.save(row);
    return toTimeTemplateListItem(saved);
  }

  async deleteTemplate(id: string): Promise<void> {
    const row = await this.getTemplateById(id);
    if (row.usageStatus === TimeTemplateUsageStatus.IN_USE) {
      throw new BadRequestException('使用中的模板無法刪除');
    }
    await this.repo.delete({ id });
  }

  /** 複製為新草稿：名稱為「原名（複製）」，撞名就往後編號；使用狀態重置 */
  async duplicateAsNewDraft(id: string): Promise<TimeTemplateListItem> {
    const source = await this.getTemplateById(id);
    const baseName = source.name.trim() || UNTITLED_DRAFT_NAME;
    const name = await freeCopyName(baseName, async (candidate) => (await this.repo.count({ where: { name: candidate } })) > 0);
    const body = JSON.parse(JSON.stringify(source.body ?? {})) as Record<string, unknown>;

    const now = String(Date.now());
    const row = this.repo.create({
      id: this.generateTemplateId(),
      name,
      usageStatus: TimeTemplateUsageStatus.IDLE,
      body,
      createdAt: now,
      updatedAt: now,
    });

    const saved = await this.repo.save(row);
    return toTimeTemplateListItem(saved);
  }

  private generateTemplateId(): string {
    const suffix = Date.now().toString(36).toUpperCase().slice(-8);
    return `TT-DRAFT-${suffix}`;
  }

  // shortcut: 先查再寫，兩人同一瞬間存同名仍可能重複；要完全擋住得在資料表加唯一索引
  private async assertNameFree(name: string): Promise<void> {
    if (name === UNTITLED_DRAFT_NAME) return;
    if ((await this.repo.count({ where: { name } })) > 0) {
      throw new ConflictException(`時間模板名稱「${name}」已經有人用了，請換一個名稱`);
    }
  }

  /** 標題不可重複（未命名的草稿除外）；空標題以預設名稱存入 DB，主鍵仍為 template_id */
  private resolveDraftName(name: string | undefined): string {
    const trimmed = String(name ?? '').trim();
    return trimmed || UNTITLED_DRAFT_NAME;
  }
}
