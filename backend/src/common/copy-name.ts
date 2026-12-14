/**
 * 複製時的新名稱，全系統同一套規則（BUG-022）：「原名（複製）」，被用掉就「原名（複製 2）」、「（複製 3）」…
 * 名稱有長度上限時，截短的是原名，後綴一定完整保留。
 */
export function copyName(base: string, attempt = 1, max = 120): string {
  const suffix = attempt <= 1 ? '（複製）' : `（複製 ${attempt}）`;
  const chars = [...base.trim()];
  const room = Math.max(1, max - [...suffix].length);
  return (chars.length > room ? chars.slice(0, room).join('') : chars.join('')) + suffix;
}

/** 依序試到沒被用掉的名稱為止（最多 50 次，之後接時間避免卡住） */
export async function freeCopyName(base: string, isTaken: (name: string) => Promise<boolean> | boolean, max = 120): Promise<string> {
  for (let attempt = 1; attempt <= 50; attempt += 1) {
    const candidate = copyName(base, attempt, max);
    if (!(await isTaken(candidate))) return candidate;
  }
  return copyName(`${base} ${Date.now()}`, 1, max);
}
