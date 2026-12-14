import { installProcessGuard } from './process-guard';

describe('未處理的 Promise 拒絕不讓程序結束（BUG-076）', () => {
  it('記錄錯誤，同一訊息 30 秒內只記一次', () => {
    const logger = { error: jest.fn() };
    const uninstall = installProcessGuard(logger as never);
    try {
      process.emit('unhandledRejection', new Error('connect ECONNREFUSED 127.0.0.1:5432'), Promise.resolve());
      process.emit('unhandledRejection', new Error('connect ECONNREFUSED 127.0.0.1:5432'), Promise.resolve());
      process.emit('unhandledRejection', new Error('另一個錯誤'), Promise.resolve());
      expect(logger.error).toHaveBeenCalledTimes(2);
      expect(logger.error.mock.calls[0][0]).toContain('服務繼續');
    } finally {
      uninstall();
    }
  });
});
