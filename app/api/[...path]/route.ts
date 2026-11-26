import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";
import { handleApi } from "../../../lib/server/api.mjs";
import { getOriginalFetch } from "vinext/shims/fetch-cache";

export const dynamic = "force-dynamic";
async function route(request: Request) {
  const user = await getChatGPTUser();
  // Native Worker fetch requires its global receiver. These live provider
  // requests also must bypass framework caching of ratings/location data.
  return handleApi(request, env, { userId: user?.userId ?? null, fetcher: getOriginalFetch().bind(globalThis) });
}
export const GET = route;
export const POST = route;
export const PUT = route;
export const DELETE = route;
