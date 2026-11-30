/**
 * The landing page's HTML, with this instance's own address in its image tags.
 *
 * Link-preview crawlers do not run script, and `og:image` / `twitter:image`
 * must be absolute URLs, so they cannot be written into the built index.html
 * (that file is the same for every install) or set from the browser. The Worker
 * answers `/` instead, takes the built shell from the assets binding and adds
 * the tags using `appOrigin`: `APP_ORIGIN`, else `PUBLIC_ORIGIN`, else the
 * address the request arrived on. A self-hosted instance therefore advertises
 * its own image and never the hosted service's.
 *
 * With no assets binding (an old local config) the request falls through to the
 * normal handling and the page is served without image tags.
 */
import { appOrigin, type LinkEnv } from "./links";

export const OG_IMAGE_PATH = "/og-image.png";
export const OG_IMAGE_ALT =
  "Mindmaps: a mint mindmap mark and wordmark on a green background";

export async function landingPage(
  req: Request,
  env: LinkEnv & { ASSETS?: Fetcher },
): Promise<Response | null> {
  if (!env.ASSETS || (req.method !== "GET" && req.method !== "HEAD")) return null;
  const res = await env.ASSETS.fetch(req);
  if (!res.ok || !(res.headers.get("content-type") ?? "").includes("text/html")) return res;

  const image = `${appOrigin(env, req)}${OG_IMAGE_PATH}`;
  const tag = (attr: string, name: string, content: string) =>
    `<meta ${attr}="${name}" content="${content.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}" />`;
  const tags = [
    tag("property", "og:image", image),
    tag("property", "og:image:type", "image/png"),
    tag("property", "og:image:width", "1200"),
    tag("property", "og:image:height", "630"),
    tag("property", "og:image:alt", OG_IMAGE_ALT),
    tag("name", "twitter:image", image),
    tag("name", "twitter:image:alt", OG_IMAGE_ALT),
  ].join("\n    ");

  return new HTMLRewriter()
    .on("head", {
      element(head) {
        head.append(`    ${tags}\n  `, { html: true });
      },
    })
    .transform(res);
}
