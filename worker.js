// Cloudflare Worker: serves the EduRecruitment landing page and handles POST /api/lead.
// Lead enquiries are written to the Leads table of the client's Airtable CRM.
//
// Configuration (Worker settings -> Variables and Secrets):
//   AIRTABLE_TOKEN           secret: Airtable token with data.records:write on the base
//   AIRTABLE_BASE_ID         the client's CRM base
//   AIRTABLE_LEADS_TABLE_ID  its Leads table
// Static files come from the ASSETS binding when deployed with wrangler.
// Deployed without assets, they are read from the public GitHub repo at the
// commit in SOURCE_REF (SOURCE_REPO = owner/name) and cached at the edge.

// Field ids of the Leads table in the client's CRM base (appn0Ta3JGTpYJQhG).
const FIELDS = {
  name: "fldocyn9dAKuyelBa",
  email: "fldSU3QitGXrirntb",
  phone: "fld9k0VQwwfJlcoxB",
  notes: "fldOo4JUkBrA3bqnI",
  source: "fldrXAM2fY7HJUYoI",
  status: "fldXgSNgMO6AtM8LG",
  dateFirstContacted: "fldXctlYHmfbUlVbB",
  createdViaForm: "fld25GAND15YQYmpv",
};

const clean = (value, max) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

async function handleLead(request, env) {
  if (request.method !== "POST") {
    return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
  }
  const { AIRTABLE_TOKEN, AIRTABLE_BASE_ID, AIRTABLE_LEADS_TABLE_ID } = env;
  if (!AIRTABLE_TOKEN || !AIRTABLE_BASE_ID || !AIRTABLE_LEADS_TABLE_ID) {
    return json({ error: "not_configured" }, 500);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_body" }, 400);
  }
  if (!body || typeof body !== "object") {
    return json({ error: "invalid_body" }, 400);
  }

  const name = clean(body.name, 120);
  const email = clean(body.email, 200);
  const phone = clean(body.phone, 40);
  const message = clean(body.message, 2000);
  if (
    !name ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ||
    !/^\+?[0-9][0-9\s()-]{6,}$/.test(phone)
  ) {
    return json({ error: "invalid_fields" }, 400);
  }

  const referrer = clean(body.referrer, 500);
  const notes = [
    message,
    `Language: ${clean(body.language, 5) || "-"}`,
    `Page: ${clean(body.page_url, 500) || "-"}`,
    referrer ? `Referrer: ${referrer}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const response = await fetch(
      `https://api.airtable.com/v0/${encodeURIComponent(AIRTABLE_BASE_ID)}/${encodeURIComponent(AIRTABLE_LEADS_TABLE_ID)}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${AIRTABLE_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          records: [
            {
              fields: {
                [FIELDS.name]: name,
                [FIELDS.email]: email,
                [FIELDS.phone]: phone,
                [FIELDS.notes]: notes,
                [FIELDS.source]: "Website",
                [FIELDS.status]: "new",
                [FIELDS.dateFirstContacted]: new Date().toISOString(),
                [FIELDS.createdViaForm]: true,
              },
            },
          ],
        }),
      },
    );
    if (!response.ok) {
      console.error("Airtable error", response.status, await response.text());
      return json({ error: "upstream_failed" }, 502);
    }
    return json({ ok: true });
  } catch (error) {
    console.error("Airtable request failed", error);
    return json({ error: "upstream_failed" }, 502);
  }
}

// Only the public site is served from the repository, never config or tooling.
const PUBLIC_PATH = /^\/(?:index\.html|styles\.css|script\.js|public\/[A-Za-z0-9._\/ %-]+)$/;
const CONTENT_TYPES = {
  html: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  mp4: "video/mp4",
};

async function serveFromRepo(request, env, ctx) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
  }
  const url = new URL(request.url);
  const path = url.pathname === "/" ? "/index.html" : url.pathname;
  if (!PUBLIC_PATH.test(path) || path.includes("..")) {
    return new Response("Not found", { status: 404 });
  }
  const cache = caches.default;
  const cacheKey = new Request(`${url.origin}${path}?ref=${env.SOURCE_REF}`);
  let response = await cache.match(cacheKey);
  if (!response) {
    const upstream = await fetch(
      `https://raw.githubusercontent.com/${env.SOURCE_REPO}/${env.SOURCE_REF}${path}`,
    );
    if (!upstream.ok) {
      return new Response("Not found", { status: upstream.status === 404 ? 404 : 502 });
    }
    const ext = path.split(".").pop().toLowerCase();
    const isPage = ext === "html";
    response = new Response(upstream.body, {
      headers: {
        "content-type": CONTENT_TYPES[ext] || "application/octet-stream",
        "cache-control": isPage ? "public, max-age=300" : "public, max-age=86400",
        "x-content-type-options": "nosniff",
      },
    });
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
  }
  return request.method === "HEAD" ? new Response(null, response) : response;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/lead") return handleLead(request, env);
    if (url.pathname === "/about") {
      return Response.redirect(`${url.origin}/#about-preview`, 302);
    }
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return serveFromRepo(request, env, ctx);
  },
};
