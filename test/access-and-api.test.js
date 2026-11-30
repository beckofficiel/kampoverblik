import test from "node:test";
import assert from "node:assert/strict";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import worker from "../src/index.js";

test("Access identity enforces read-only access, validation and concurrent updates", async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = { ...await exportJWK(publicKey), kid: "test", alg: "RS256", use: "sig" };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    assert.equal(String(url), "https://test.cloudflareaccess.com/cdn-cgi/access/certs");
    return Response.json({ keys: [jwk] });
  };
  let row;
  const env = {
    TEAM_DOMAIN: "https://test.cloudflareaccess.com",
    POLICY_AUD: "test-audience",
    LEADER_EMAIL: "leader@example.com",
    DB: {
      prepare(sql) {
        return {
          bind(...args) {
            return {
              async run() {
                if (sql.startsWith("INSERT")) {
                  row = { id: args[0], opponent: args[1], match_date: args[2], assignments: args[3], revision: 1, updated_at: args[4] };
                  return { meta: { changes: 1 } };
                }
                if (!row || row.id !== args[4] || row.revision !== args[5]) return { meta: { changes: 0 } };
                Object.assign(row, { opponent: args[0], match_date: args[1], assignments: args[2], updated_at: args[3], revision: row.revision + 1 });
                return { meta: { changes: 1 } };
              },
            };
          },
          async all() { return { results: row ? [row] : [] }; },
        };
      },
    },
    ASSETS: { async fetch() { return new Response("asset"); } },
  };
  async function token(email, audience = env.POLICY_AUD, expiry = "1h") {
    return new SignJWT({ email }).setProtectedHeader({ alg: "RS256", kid: "test" })
      .setIssuer(env.TEAM_DOMAIN).setAudience(audience).setExpirationTime(expiry).sign(privateKey);
  }
  async function request(path, jwt, options = {}) {
    return worker.fetch(new Request(`https://example.com${path}`, {
      ...options,
      headers: { ...(jwt ? { "Cf-Access-Jwt-Assertion": jwt } : {}), ...options.headers },
    }), env);
  }
  const assignments = Object.fromEntries(["bus", "visitation1a", "visitation1b", "visitation2a", "visitation2b", "visitation3a", "visitation3b", "spotter", "entrance1", "entrance2", "b1a", "b1b", "albani1", "albani2"].map((key) => [key, ""]));
  const payload = { opponent: "Modstander", date: "2026-03-01", assignments };
  const write = (method, body, origin = "https://example.com") => ({
    method, headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  try {
    const leader = await token("LEADER@example.com");
    const viewer = await token("viewer@example.com");
    assert.equal((await request("/", null)).status, 403);
    assert.equal((await request("/", await token("viewer@example.com", "wrong"))).status, 403);
    assert.equal((await request("/", await token("viewer@example.com", env.POLICY_AUD, "0s"))).status, 403);
    assert.equal((await request("/", viewer)).status, 200);
    assert.equal((await (await request("/api/session", viewer)).json()).canEdit, false);
    assert.equal((await request("/api/matches", viewer, write("POST", payload))).status, 403);
    assert.equal((await request("/api/matches", leader, write("POST", payload, "https://other.example"))).status, 403);
    assert.equal((await request("/api/matches", leader, write("POST", { ...payload, date: "2026-02-30" }))).status, 400);
    const created = await request("/api/matches", leader, write("POST", payload));
    assert.equal(created.status, 201);
    const saved = await created.json();
    assert.equal((await (await request("/api/matches", viewer)).json()).length, 1);
    assert.equal((await request(`/api/matches/${saved.id}`, viewer, write("PUT", { ...payload, revision: 1 }))).status, 403);
    assert.equal((await request(`/api/matches/${saved.id}`, leader, write("PUT", { ...payload, revision: 1 }))).status, 200);
    assert.equal((await request(`/api/matches/${saved.id}`, leader, write("PUT", { ...payload, revision: 1 }))).status, 409);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
