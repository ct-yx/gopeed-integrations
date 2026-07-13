import assert from "node:assert/strict";
import test from "node:test";
import { redactSensitive } from "../src/redact.js";

test("redacts sensitive extension settings and request headers", () => {
  const result = redactSensitive({
    settings: [{ name: "clientSecret", value: "private-value" }, { name: "quality", value: 80 }],
    extra: { header: { Cookie: "session-value", Referer: "https://example.com" } },
  });
  assert.equal(result.settings[0].value, "[REDACTED]");
  assert.equal(result.settings[1].value, 80);
  assert.equal(result.extra.header.Cookie, "[REDACTED]");
  assert.equal(result.extra.header.Referer, "https://example.com");
});
