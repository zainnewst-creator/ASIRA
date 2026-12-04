// ===================================================
// أداة تسجيل الأحداث الآمنة (Production-Safe Logger)
// تكتم رسائل التصحيح في بيئة الإنتاج للحفاظ على نظافة Console (L-01)
// ===================================================

const isProd = typeof import.meta !== 'undefined' && Boolean((import.meta as any).env?.PROD);

export const logger = {
  info: (...args: unknown[]): void => {
    if (!isProd) {
      console.info(...args);
    }
  },
  warn: (...args: unknown[]): void => {
    if (!isProd) {
      console.warn(...args);
    }
  },
  error: (...args: unknown[]): void => {
    console.error(...args);
  },
};
