// Vercel Function: the whole game API. vercel.json sends every /api/* request here, and the
// original path is passed on as ?__path= so the shared core can route it.
import { createApp } from "../server/core.mjs";
import { redisStore } from "../server/store.mjs";

let app = null;
function getApp() {
  if (!app) {
    if (!process.env.SESSION_SECRET) throw new Error("SESSION_SECRET is not set");
    app = createApp({ store: redisStore(), secret: process.env.SESSION_SECRET });
  }
  return app;
}

async function handle(request) {
  const url = new URL(request.url);
  const path = url.searchParams.get("__path");
  if (path !== null) {
    url.searchParams.delete("__path");
    url.pathname = "/api/" + path.replace(/^\/+/, "");
  }
  const init = { method: request.method, headers: request.headers };
  if (!["GET", "HEAD"].includes(request.method)) init.body = await request.arrayBuffer();
  try {
    return await getApp().handle(new Request(url, init));
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Server not set up: " + e.message }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
