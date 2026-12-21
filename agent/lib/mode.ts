// Keep browser-scoped sample data separate from every Vercel environment.
export const localDemo =
  process.env.PODGE_LOCAL_DEMO === "1" && !process.env.VERCEL && !process.env.VERCEL_ENV;
