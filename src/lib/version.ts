import pkg from '../../package.json';

/**
 * Uygulama sürümü – tek kaynak `package.json`.
 * Senkron, `tests/update.test.ts` içinde doğrulanır; bu yüzden kapsam dışıdır.
 */
export const APP_VERSION: string = pkg.version;
