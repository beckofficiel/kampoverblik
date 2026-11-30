import { createRemoteJWKSet, jwtVerify } from "jose";

const slots = [
  "bus", "visitation1a", "visitation1b", "visitation2a", "visitation2b",
  "visitation3a", "visitation3b", "spotter", "entrance1", "entrance2",
  "b1a", "b1b", "albani1", "albani2",
];
const keySets = new Map();

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

export function validateMatch(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  if (typeof data.opponent !== "string" || !data.opponent.trim() || data.opponent.trim().length > 100) return null;
  if (typeof data.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data.date)) return null;
  const parsedDate = new Date(`${data.date}T00:00:00Z`);
  if (Number.isNaN(parsedDate.valueOf()) || parsedDate.toISOString().slice(0, 10) !== data.date) return null;
  if (!data.assignments || typeof data.assignments !== "object" || Array.isArray(data.assignments)) return null;
  if (Object.keys(data.assignments).length !== slots.length || slots.some((key) =>
    typeof data.assignments[key] !== "string" || data.assignments[key].trim().length > 80
  )) return null;
  return {
    opponent: data.opponent.trim(),
    date: data.date,
    assignments: Object.fromEntries(slots.map((key) => [key, data.assignments[key].trim()])),
  };
}

async function authenticate(request, env) {
  if (!env.TEAM_DOMAIN || !env.POLICY_AUD || !env.LEADER_EMAIL ||
      !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(env.TEAM_DOMAIN) ||
      !env.LEADER_EMAIL.includes("@") || env.POLICY_AUD.startsWith("INDSAET_")) {
    console.error("Cloudflare Access is not configured");
    return null;
  }
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return null;
  if (!keySets.has(env.TEAM_DOMAIN)) {
    keySets.set(env.TEAM_DOMAIN, createRemoteJWKSet(new URL(`${env.TEAM_DOMAIN}/cdn-cgi/access/certs`)));
  }
  try {
    const { payload } = await jwtVerify(token, keySets.get(env.TEAM_DOMAIN), {
      issuer: env.TEAM_DOMAIN,
      audience: env.POLICY_AUD,
      algorithms: ["RS256"],
      requiredClaims: ["exp", "email"],
    });
    if (typeof payload.email !== "string" || !payload.email) return null;
    return { email: payload.email, canEdit: payload.email.toLowerCase() === env.LEADER_EMAIL.trim().toLowerCase() };
  } catch (error) {
    console.error("Cloudflare Access verification failed", error instanceof Error ? error.code || error.name : "unknown error");
    return null;
  }
}

function serialize(row) {
  return {
    id: row.id, opponent: row.opponent, date: row.match_date,
    assignments: JSON.parse(row.assignments), revision: row.revision, updatedAt: row.updated_at,
  };
}

async function handleApi(request, env, user, path) {
  if (path === "/api/session" && request.method === "GET") return json(user);
  if (path === "/api/matches" && request.method === "GET") {
    const { results } = await env.DB.prepare("SELECT * FROM matches ORDER BY match_date DESC, updated_at DESC").all();
    return json(results.map(serialize));
  }
  const match = path.match(/^\/api\/matches\/([0-9a-f-]{36})$/);
  if ((path === "/api/matches" && request.method === "POST") || (match && request.method === "PUT")) {
    if (!user.canEdit) return json({ error: "Kun teamlederen kan ændre bemandingen." }, 403);
    if (request.headers.get("Origin") !== new URL(request.url).origin) return json({ error: "Ugyldig oprindelse." }, 403);
    let data;
    try {
      const body = await request.text();
      if (body.length > 10000) return json({ error: "Indholdet er for stort." }, 400);
      data = JSON.parse(body);
    } catch {
      return json({ error: "Ugyldige data." }, 400);
    }
    const validated = validateMatch(data);
    if (!validated || (match && (!Number.isSafeInteger(data.revision) || data.revision < 1))) {
      return json({ error: "Udfyld modstander og en gyldig dato. Navne må højst være 80 tegn." }, 400);
    }
    const now = new Date().toISOString();
    if (!match) {
      const id = crypto.randomUUID();
      await env.DB.prepare("INSERT INTO matches (id, opponent, match_date, assignments, updated_at) VALUES (?, ?, ?, ?, ?)")
        .bind(id, validated.opponent, validated.date, JSON.stringify(validated.assignments), now).run();
      return json({ id, ...validated, revision: 1, updatedAt: now }, 201);
    }
    const result = await env.DB.prepare("UPDATE matches SET opponent = ?, match_date = ?, assignments = ?, revision = revision + 1, updated_at = ? WHERE id = ? AND revision = ?")
      .bind(validated.opponent, validated.date, JSON.stringify(validated.assignments), now, match[1], data.revision).run();
    if (!result.meta.changes) return json({ error: "Kampen er ændret eller findes ikke længere. Genindlæs siden, før du prøver igen." }, 409);
    return json({ id: match[1], ...validated, revision: data.revision + 1, updatedAt: now });
  }
  return json({ error: "Siden findes ikke." }, 404);
}

export default {
  async fetch(request, env) {
    const user = await authenticate(request, env);
    if (!user) return json({ error: "Adgang nægtet. Log ind via Cloudflare Access, eller kontakt administratoren." }, 403);
    try {
      const path = new URL(request.url).pathname;
      if (path.startsWith("/api/")) return await handleApi(request, env, user, path);
      const response = await env.ASSETS.fetch(request);
      const headers = new Headers(response.headers);
      headers.set("Cache-Control", "no-store");
      headers.set("X-Content-Type-Options", "nosniff");
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    } catch (error) {
      console.error("Request failed", error);
      return json({ error: "Der opstod en fejl. Prøv igen eller kontakt administratoren." }, 500);
    }
  },
};
