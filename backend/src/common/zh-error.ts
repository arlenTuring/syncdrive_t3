import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { QueryFailedError } from 'typeorm';

/**
 * 錯誤訊息一律中文（BUG-054）。
 * 欄位驗證（class-validator）、上傳（multer）與少數程式內建的英文訊息在這裡換成中文；
 * 已經是中文、或不認得的訊息照原樣回傳。錯誤代碼（code）不動，串接方照舊用代碼判斷。
 */
const ORDER_STATUS: Record<string, string> = {
  PENDING: '等待執行', PROCESSING: '執行中', END: '已結束', FAULTED: '異常結束', CANCELLED: '已取消',
};

const RULES: Array<[RegExp, (...m: string[]) => string]> = [
  [/^each value in (.+?) must be (.+)$/, (f, rest) => `${f} 的每一項${translateErrorMessage(`x must be ${rest}`).replace(/^x /, '')}`],
  [/^(.+?) must contain at least (\d+) elements?$/, (f, n) => `${f} 至少要有 ${n} 項`],
  [/^(.+?) must contain no more than (\d+) elements?$/, (f, n) => `${f} 最多 ${n} 項`],
  [/^(.+?) must contain not more than (\d+) elements?$/, (f, n) => `${f} 最多 ${n} 項`],
  [/^(.+?) should not be empty$/, (f) => `${f} 不可空白`],
  [/^(.+?) should not be null or undefined$/, (f) => `${f} 必須填寫`],
  [/^(.+?) must be a string$/, (f) => `${f} 必須是文字`],
  [/^(.+?) must be an integer number$/, (f) => `${f} 必須是整數`],
  [/^(.+?) must be a number conforming to the specified constraints$/, (f) => `${f} 必須是數字`],
  [/^(.+?) must be a positive number$/, (f) => `${f} 必須大於 0`],
  [/^(.+?) must be a boolean value$/, (f) => `${f} 必須是 true 或 false`],
  [/^(.+?) must be an array$/, (f) => `${f} 必須是清單`],
  [/^(.+?) must be an object$/, (f) => `${f} 必須是物件`],
  [/^(.+?) must be a UUID$/, (f) => `${f} 格式不正確`],
  [/^(.+?) must be an email$/, (f) => `${f} 不是正確的電子郵件格式`],
  [/^(.+?) must be a valid ISO 8601 date string$/, (f) => `${f} 時間格式不正確`],
  [/^(.+?) must be a Date instance$/, (f) => `${f} 時間格式不正確`],
  [/^(.+?) must be one of the following values: (.*)$/, (f, values) => `${f} 只能是：${values}`],
  [/^(.+?) must be (?:longer than or equal to|at least) (\d+) characters?$/, (f, n) => `${f} 至少 ${n} 個字`],
  [/^(.+?) must be shorter than or equal to (\d+) characters?$/, (f, n) => `${f} 最多 ${n} 個字`],
  [/^(.+?) must not be less than (\S+)$/, (f, n) => `${f} 不可小於 ${n}`],
  [/^(.+?) must not be greater than (\S+)$/, (f, n) => `${f} 不可大於 ${n}`],
  [/^(.+?) must match (.+) regular expression$/, (f) => `${f} 格式不正確`],
  [/^property (.+?) should not exist$/, (f) => `不支援的欄位：${f}`],
  [/^Validation failed \(numeric string is expected\)$/, () => '必須是數字'],
  [/^Validation failed \(uuid(?: v\d)? is expected\)$/, () => '編號格式不正確'],
  [/^Validation failed \(boolean string is expected\)$/, () => '必須是 true 或 false'],
  [/^File too large$/, () => '檔案太大，超過上傳上限'],
  [/^Too many files$/, () => '一次只能上傳一個檔案'],
  [/^Too many fields$/, () => '表單欄位太多'],
  [/^Unexpected field$/, () => '不支援的上傳欄位'],
  [/^Field (?:name|value) too long$/, () => '表單欄位太長'],
  [/^Multipart: Boundary not found$/, () => '上傳格式不正確'],
  [/^Unexpected token .* in JSON.*$|^Unexpected end of JSON input$|^.* is not valid JSON$/, () => '請求內容不是正確的 JSON'],
  [/^request entity too large$/i, () => '請求內容太大'],
  [/^Invalid table name$/, () => '資料表名稱不正確'],
  [/^Invalid state transition: '(\w+)' → '(\w+)'\.?$/, (from, to) => `訂單狀態不能從「${ORDER_STATUS[from] ?? from}」改成「${ORDER_STATUS[to] ?? to}」`],
  [/^Forbidden resource$/, () => '沒有權限執行這個動作'],
  [/^Unauthorized$/, () => '尚未登入或登入已過期'],
  [/^Cannot (GET|POST|PUT|PATCH|DELETE) (.+)$/, (method, path) => `找不到這個 API：${method} ${path}`],
  [/^Bad Request$/, () => '請求內容不正確'],
  [/^Not Found$/, () => '找不到資料'],
  [/^Internal server error$/, () => '伺服器內部錯誤'],
];

export function translateErrorMessage(message: string): string {
  if (/[一-鿿]/.test(message)) return message;
  for (const [pattern, render] of RULES) {
    const match = pattern.exec(message);
    if (match) return render(...match.slice(1));
  }
  return message;
}

function translateValue(value: unknown): unknown {
  if (typeof value === 'string') return translateErrorMessage(value);
  if (Array.isArray(value)) return value.map(translateValue);
  return value;
}

/** 全域錯誤過濾：只換訊息文字，狀態碼、代碼與其他欄位照原樣 */
@Catch(HttpException)
export class ChineseErrorFilter extends BaseExceptionFilter implements ExceptionFilter {
  catch(error: HttpException, host: ArgumentsHost) {
    if (host.getType() !== 'http') return super.catch(error, host);
    const response = host.switchToHttp().getResponse();
    if (response.headersSent) return;
    const status = error.getStatus();
    const raw = error.getResponse();
    const body: Record<string, unknown> = typeof raw === 'string'
      ? { statusCode: status, message: translateErrorMessage(raw) }
      : { ...(raw as Record<string, unknown>) };
    if (typeof raw !== 'string' && 'message' in body) body.message = translateValue(body.message);
    response.status(status).json(body);
  }
}

/**
 * 資料庫因為輸入格式不對而拒絕（例如編號不是 UUID、數字欄位給了文字）：這是呼叫端的錯，回 400，
 * 不要變成 500（BUG-058）。其他資料庫錯誤照舊交給 Nest 回 500。
 */
@Catch(QueryFailedError)
export class InvalidInputQueryFilter extends BaseExceptionFilter implements ExceptionFilter {
  catch(error: QueryFailedError, host: ArgumentsHost) {
    const code = (error as QueryFailedError & { driverError?: { code?: string } }).driverError?.code;
    if (host.getType() !== 'http' || (code !== '22P02' && code !== '22007' && code !== '22008' && code !== '22003')) {
      return super.catch(error, host);
    }
    const response = host.switchToHttp().getResponse();
    if (response.headersSent) return;
    const message = code === '22003' ? '數值超出允許範圍' : code === '22P02' ? '編號或數值格式不正確' : '時間格式不正確';
    response.status(400).json({ statusCode: 400, message, error: 'Bad Request' });
  }
}
