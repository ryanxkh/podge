export function canonicalOrigin(origin: string | undefined) {
  return origin?.startsWith("https://") && URL.canParse(origin) && new URL(origin).origin === origin
    ? origin
    : null;
}
