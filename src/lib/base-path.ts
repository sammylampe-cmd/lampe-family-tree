export const BASE_PATH = "/lampe-family-tree";

export function withBase(path: string) {
  const suffix = path.startsWith("/") ? path : `/${path}`;
  return `${BASE_PATH}${suffix}`;
}
