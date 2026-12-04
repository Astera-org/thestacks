import { getSitemapOrganizations } from "@/api/sitemap";
import { serverApiContext } from "@/server/api.server";
import { redirect } from "react-router";
import { Route } from "./+types/sitemap-organizations.xml";

export async function loader({ context, request }: Route.LoaderArgs) {
  try {
    const host = request.headers.get("host");
    const { v0Http } = context.get(serverApiContext);
    const xml = await getSitemapOrganizations(
      {
        "X-Forwarded-Host": host || ""
      },
      v0Http
    );

    return new Response(xml, {
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": "public, max-age=3600"
      }
    });
  } catch (error) {
    console.error("Failed to load organizations sitemap", error);
    throw redirect("/not-found", { status: 404 });
  }
}
