import { reactRouter } from "@react-router/dev/vite";
import { defineConfig, loadEnv } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const backendUrl = env.BACKEND_URL;

  if (command === "serve") {
    if (!backendUrl) {
      throw new Error("Set BACKEND_URL (e.g. in .env) to run the dev server");
    }
    // Dev SSR runs in this process; expose the variable to server code.
    process.env.BACKEND_URL ??= backendUrl;
  }

  return {
    plugins: [reactRouter(), tsconfigPaths()],
    build: {
      manifest: true
    },
    server: {
      host: "::",
      port: 3000,
      open: env.VITE_DEV_OPEN === "true",
      allowedHosts: env.VITE_ALLOWED_HOSTS
        ? env.VITE_ALLOWED_HOSTS.split(",")
        : ["thestacks.org"],
      proxy: backendUrl
        ? {
            "/api": {
              target: backendUrl,
              changeOrigin: true,
              secure: false
            }
          }
        : undefined
    },
    resolve: {
      // myst-transforms imports katex's raw ESM source, which Vercel's
      // function runtime cannot handle, so bundle both instead of
      // leaving them external.
      noExternal: ["myst-transforms", "katex"]
    },
    optimizeDeps: {
      include: ["react", "react-dom", "react-hook-form"]
    },
    define: {
      __APP_VERSION__: JSON.stringify(process.env.npm_package_version),
      __BUILD_MODE__: JSON.stringify(mode),
      __API_BASE__: JSON.stringify("/api")
    }
  };
});
