// Cloudflare Worker: serves the static landing page (assets binding) and handles POST /api/lead.
// Lead enquiries are written to the existing EduRecruitment Airtable Leads table
// (same field ids as the Next.js contact form). Secrets live in Worker secrets only:
//   wrangler secret put AIRTABLE_TOKEN | AIRTABLE_BASE_ID | AIRTABLE_LEADS_TABLE_ID
// A copied base gets new field ids: set AIRTABLE_FIELD_IDS (JSON with the same keys as
// DEFAULT_FIELDS) to override them. Without it the original CRM base's ids are used.

const DEFAULT_FIELDS = {
  name: "fldr8bcFX6sJQNFt4",
  email: "fldUg9EZQwiDge1xw",
  phone: "fld6TUpwo5KG3Ej2T",
  notes: "fldAjcRwFbugICx6f",
  source: "fldRGFuZ4iPMerzPc",
  status: "fldKJPH5um6UoeRwl",
  dateFirstContacted: "fldlhjpImv79q0Mwi",
  createdViaForm: "fldHxI1DXa5AVW0qS",
};

function fieldIds(env) {
  if (!env.AIRTABLE_FIELD_IDS) return DEFAULT_FIELDS;
  try {
    const ids = JSON.parse(env.AIRTABLE_FIELD_IDS);
    return Object.keys(DEFAULT_FIELDS).every((k) => typeof ids[k] === "string") ? ids : null;
  } catch {
    return null;
  }
}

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
  const FIELDS = fieldIds(env);
  if (!AIRTABLE_TOKEN || !AIRTABLE_BASE_ID || !AIRTABLE_LEADS_TABLE_ID || !FIELDS) {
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/lead") return handleLead(request, env);
    if (url.pathname === "/about") {
      return Response.redirect(`${url.origin}/#about-preview`, 302);
    }
    return env.ASSETS.fetch(request);
  },
};
