/**
 * 存檔排隊：一次只送一個，下一個等前一個回來（成功或失敗）才開始。
 * 儲存要帶上一次回來的版本號；兩個同時在飛，後一個會帶到舊版本號，被後端誤判成「已被其他人修改」。
 */
export function createSaveQueue(): <T>(run: () => Promise<T>) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve();
  return (run) => {
    const next = tail.then(run, run);
    tail = next;
    return next;
  };
}
