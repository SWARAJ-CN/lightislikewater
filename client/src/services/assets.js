// The standalone distribution embeds the same artwork and GLBs as the web build.
export function asset(path) {
  return globalThis.LUMEN_ASSETS?.[path] || path;
}
