import { routes, type VercelConfig } from "@vercel/config/v1";

const backendUrl = process.env.BACKEND_URL;
if (!backendUrl) throw new Error("BACKEND_URL is not set");

export const config: VercelConfig = {
  framework: "react-router",
  // You would think this should use ${deploymentEnv("BACKEND_URL")}, but that doesn't work.
  rewrites: [routes.rewrite("/api/:path(.*)", `${backendUrl}/api/:path`)]
};
