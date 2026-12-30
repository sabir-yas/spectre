import { fileURLToPath } from "node:url";

export default {
  // The test build gets its own directory so it never collides with a running dev server.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // The container build is plain files behind Caddy: no Node server in production.
  output: process.env.SPECTRE_STATIC === "1" ? "export" : undefined,
  // Otherwise Turbopack goes looking for lockfiles in parent directories.
  turbopack: { root: fileURLToPath(new URL(".", import.meta.url)) },
};
