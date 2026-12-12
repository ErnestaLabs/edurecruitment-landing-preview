// Vercel serverless function: receives the landing-page enquiry and writes it to the
// existing EduRecruitment Airtable Leads table (same field ids as the Next.js contact form).
// The token only ever lives in Vercel env vars, never in browser JavaScript.
//
// Env vars: AIRTABLE_TOKEN, AIRTABLE_BASE_ID, AIRTABLE_LEADS_TABLE_ID

const FIELDS = {
  name: "fldr8bcFX6sJQNFt4",
  phone: "fld6TUpwo5KG3Ej2T",
  notes: "fldAjcRwFbugICx6f",
  source: "fldRGFuZ4iPMerzPc",
  status: "fldKJPH5um6UoeRwl",
  dateFirstContacted: "fldlhjpImv79q0Mwi",
  createdViaForm: "fldHxI1DXa5AVW0qS",
};

const clean = (value, max) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "method_not_allowed" });
  }

  const { AIRTABLE_TOKEN, AIRTABLE_BASE_ID, AIRTABLE_LEADS_TABLE_ID } =
    process.env;
  if (!AIRTABLE_TOKEN || !AIRTABLE_BASE_ID || !AIRTABLE_LEADS_TABLE_ID) {
    return res.status(500).json({ error: "not_configured" });
  }

  const body = typeof req.body === "string" ? safeParse(req.body) : req.body;
  if (!body || typeof body !== "object") {
    return res.status(400).json({ error: "invalid_body" });
  }

  const name = clean(body.name, 120);
  const phone = clean(body.phone, 40);
  const message = clean(body.message, 2000);
  if (!name || !/^\+?[0-9][0-9\s()-]{6,}$/.test(phone)) {
    return res.status(400).json({ error: "invalid_fields" });
  }

  // The Leads table has a single Notes field, so context goes in there with the message.
  const notes = [
    message,
    `Language: ${clean(body.language, 5) || "-"}`,
    `Page: ${clean(body.page_url, 500) || "-"}`,
    clean(body.referrer, 500) ? `Referrer: ${clean(body.referrer, 500)}` : "",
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
                [FIELDS.phone]: phone,
                [FIELDS.notes]: notes,
                [FIELDS.source]: "Website",
                [FIELDS.status]: "New",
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
      return res.status(502).json({ error: "upstream_failed" });
    }
    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error("Airtable request failed", error);
    return res.status(502).json({ error: "upstream_failed" });
  }
};

function safeParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
