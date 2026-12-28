import { fileURLToPath } from "node:url";

export default {
  // The test build gets its own directory so it never collides with a running dev server.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Otherwise Turbopack goes looking for lockfiles in parent directories.
  turbopack: { root: fileURLToPath(new URL(".", import.meta.url)) },
};
