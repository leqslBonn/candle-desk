// Lets node's type stripping load app modules that import siblings without an extension, as Vite allows.
// Register it from a test with `register('./ts-resolve-hook.mjs', import.meta.url)` before importing src/*.ts.
export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context);
  } catch (error) {
    if (error?.code !== 'ERR_MODULE_NOT_FOUND' || !/^\.{1,2}\//.test(specifier) || /\.[cm]?[jt]s$/.test(specifier)) throw error;
    return next(`${specifier}.ts`, context);
  }
}
