import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";
import { handleApi } from "../../../lib/server/api.mjs";

export const dynamic = "force-dynamic";
async function route(request: Request) {
  const user = await getChatGPTUser();
  return handleApi(request, env, { userId: user?.userId ?? null });
}
export const GET = route;
export const POST = route;
export const PUT = route;
export const DELETE = route;
