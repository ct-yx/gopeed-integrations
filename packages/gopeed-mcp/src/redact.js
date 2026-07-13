const sensitiveKey = /(?:cookie|token|secret|password|authorization|api[_-]?key)/i;

export function redactSensitive(value, key = "") {
  if (Array.isArray(value)) return value.map((item) => redactSensitive(item));
  if (value && typeof value === "object") {
    const redacted = Object.fromEntries(Object.entries(value).map(([childKey, childValue]) => [
      childKey,
      sensitiveKey.test(childKey) ? redactValue(childValue) : redactSensitive(childValue, childKey),
    ]));
    if (typeof value.name === "string" && sensitiveKey.test(value.name) && "value" in value) {
      redacted.value = redactValue(value.value);
    }
    return redacted;
  }
  return sensitiveKey.test(key) ? redactValue(value) : value;
}

function redactValue(value) {
  if (value === null || value === undefined || value === "") return value;
  return "[REDACTED]";
}
