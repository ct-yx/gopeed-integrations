import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";

const DEFAULT_BASE_URL = "http://127.0.0.1:9999";

export class GopeedApiError extends Error {
  constructor(message, { status, code, cause } = {}) {
    super(message, { cause });
    this.name = "GopeedApiError";
    this.status = status;
    this.code = code;
  }
}

export class GopeedClient {
  constructor({ baseUrl = process.env.GOPEED_BASE_URL, socketPath = process.env.GOPEED_SOCKET_PATH, token = process.env.GOPEED_API_TOKEN, timeoutMs = 15_000 } = {}) {
    this.baseUrl = baseUrl || null;
    this.socketPath = socketPath || (this.baseUrl ? null : path.join(os.tmpdir(), "gopeed.sock"));
    this.token = token || null;
    this.timeoutMs = timeoutMs;
  }

  async request(method, pathname, { query, body } = {}) {
    const suffix = query ? `?${new URLSearchParams(query).toString()}` : "";
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const headers = { Accept: "application/json" };
    if (payload !== undefined) {
      headers["Content-Type"] = "application/json";
      headers["Content-Length"] = Buffer.byteLength(payload);
    }
    if (this.token) headers["X-Api-Token"] = this.token;

    const response = await this.#send(method, `${pathname}${suffix}`, headers, payload);
    let json;
    try {
      json = response.body ? JSON.parse(response.body) : null;
    } catch (cause) {
      throw new GopeedApiError("Gopeed returned invalid JSON", { status: response.status, cause });
    }
    if (response.status < 200 || response.status >= 300) {
      throw new GopeedApiError(json?.message || `Gopeed request failed with HTTP ${response.status}`, { status: response.status, code: json?.code });
    }
    if (json?.code !== 0) {
      throw new GopeedApiError(json?.message || "Gopeed returned an API error", { status: response.status, code: json?.code });
    }
    return json?.data;
  }

  async #send(method, pathname, headers, payload) {
    if (this.baseUrl) return this.#sendHttp(method, pathname, headers, payload, this.baseUrl);
    try {
      return await this.#sendSocket(method, pathname, headers, payload, this.socketPath);
    } catch (socketError) {
      if (process.env.GOPEED_BASE_URL) throw socketError;
      try {
        return await this.#sendHttp(method, pathname, headers, payload, DEFAULT_BASE_URL);
      } catch {
        throw new GopeedApiError(
          `Unable to reach Gopeed at ${this.socketPath} or ${DEFAULT_BASE_URL}. Start Gopeed, or set GOPEED_BASE_URL / GOPEED_SOCKET_PATH.`,
          { cause: socketError },
        );
      }
    }
  }

  #sendHttp(method, pathname, headers, payload, baseUrl) {
    const url = new URL(pathname, baseUrl);
    return new Promise((resolve, reject) => {
      const request = http.request(url, { method, headers, timeout: this.timeoutMs }, (response) => collectResponse(response, resolve, reject));
      request.on("timeout", () => request.destroy(new Error("request timed out")));
      request.on("error", reject);
      if (payload) request.write(payload);
      request.end();
    });
  }

  #sendSocket(method, pathname, headers, payload, socketPath) {
    return new Promise((resolve, reject) => {
      const socket = net.createConnection({ path: socketPath });
      let raw = "";
      socket.setTimeout(this.timeoutMs);
      socket.on("connect", () => {
        const headerLines = Object.entries(headers).map(([key, value]) => `${key}: ${value}`);
        socket.write([`${method} ${pathname} HTTP/1.1`, "Host: localhost", ...headerLines, "", payload || ""].join("\r\n"));
      });
      socket.on("data", (chunk) => { raw += chunk.toString("utf8"); });
      socket.on("timeout", () => socket.destroy(new Error("request timed out")));
      socket.on("error", reject);
      socket.on("end", () => {
        const divider = raw.indexOf("\r\n\r\n");
        const head = raw.slice(0, divider);
        const body = raw.slice(divider + 4);
        const status = Number(head.match(/^HTTP\/\d\.\d\s+(\d+)/m)?.[1]);
        if (!status) return reject(new Error("invalid HTTP response over Unix socket"));
        resolve({ status, body });
      });
    });
  }
}

function collectResponse(response, resolve, reject) {
  let body = "";
  response.setEncoding("utf8");
  response.on("data", (chunk) => { body += chunk; });
  response.on("end", () => resolve({ status: response.statusCode || 500, body }));
  response.on("error", reject);
}
