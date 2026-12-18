// ../adaptador/node_modules/@terminal3/t3n-client/dist/index.esm.js
var T3nError = class extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
    this.name = "T3nError";
  }
};
var REASON_CODE = /^(?:contract:)?[a-z0-9_]{1,64}$/;
function readReason(value) {
  return typeof value === "string" && REASON_CODE.test(value) ? value : void 0;
}
var AttestedTlsError = class extends T3nError {
  constructor(message, origin) {
    super(message, "ATTESTED_TLS_ERROR");
    this.origin = origin;
    this.name = "AttestedTlsError";
  }
};
var ContractResponseError = class extends T3nError {
  constructor(message, raw) {
    super(message, "CONTRACT_RESPONSE_ERROR");
    this.raw = raw;
    this.name = "ContractResponseError";
  }
};
function parseContractResponse(raw, schema) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new ContractResponseError(`Contract response is not valid JSON: ${detail}`, raw);
  }
  return schema ? schema.parse(parsed) : parsed;
}
var SUBJECT_TOKEN_HEADER = "X-T3N-Subject-Token";
var InvokeError = class extends T3nError {
  constructor(message, status, reason) {
    super(message, "AGENT_EXECUTE_ERROR");
    this.status = status;
    this.reason = reason;
    this.name = "InvokeError";
  }
};
function reasonFromBody(text, secrets) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return void 0;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed))
    return void 0;
  const reason = readReason(parsed.reason);
  if (reason === void 0)
    return void 0;
  const overlaps = secrets.some((secret) => secret !== void 0 && secret.length > 0 && (reason.includes(secret) || secret.includes(reason)));
  return overlaps ? void 0 : reason;
}
var LOCAL_DEV_HOSTNAMES = /* @__PURE__ */ new Set(["localhost", "127.0.0.1", "::1"]);
var networkErrorMessage = (label) => `${label} request failed: network or transport error (connection failure, or the response timed out)`;
var httpErrorMessage = (label, status) => `${label} request failed: server returned HTTP ${status}`;
function assertSecureBaseUrl(baseUrl) {
  let parsed;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new InvokeError("invalid baseUrl: must be an absolute URL (e.g. https://node.example.com)");
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, "");
  if (parsed.protocol !== "https:" && !LOCAL_DEV_HOSTNAMES.has(host)) {
    throw new InvokeError("insecure baseUrl: HTTPS required to send a credential (localhost/127.0.0.1/[::1] exempted for local dev)");
  }
}
function readBodyWithAbort(response, signal) {
  if (signal.aborted) {
    return Promise.reject(new Error("invoke request timed out"));
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      reject(new Error("invoke request timed out"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    response.text().then((text) => {
      signal.removeEventListener("abort", onAbort);
      resolve(text);
    }, (err) => {
      signal.removeEventListener("abort", onAbort);
      reject(err instanceof Error ? err : new Error(String(err)));
    });
  });
}
function credentialHeader(credential) {
  const { apiKey, bearer } = credential;
  const invalid = new InvokeError("invalid credential: pass exactly one of apiKey or bearer");
  if (apiKey === void 0 === (bearer === void 0))
    throw invalid;
  const value = apiKey ?? bearer;
  if (typeof value !== "string" || value.length === 0)
    throw invalid;
  return apiKey !== void 0 ? { "X-T3N-Api-Key": value } : { Authorization: `Bearer ${value}` };
}
function subjectTokenHeader(subjectToken) {
  if (subjectToken === void 0)
    return {};
  if (typeof subjectToken !== "string" || subjectToken.length === 0) {
    throw new InvokeError("invalid subjectToken: must be a non-empty string when given");
  }
  return { [SUBJECT_TOKEN_HEADER]: subjectToken };
}
async function invoke(opts, schema) {
  const { baseUrl, request, subjectToken, timeoutMs = 3e4 } = opts;
  const text = await postKeyed("/api/invoke", "invoke", {
    baseUrl,
    credential: opts,
    ...subjectToken !== void 0 ? { subjectToken } : {},
    body: request,
    timeoutMs,
    ...opts.fetch !== void 0 ? { fetch: opts.fetch } : {}
  });
  return parseContractResponse(text, schema);
}
async function postKeyed(path, label, args) {
  const { baseUrl, credential, subjectToken, body, timeoutMs, fetch: fetch2 } = args;
  assertSecureBaseUrl(baseUrl);
  const auth = { ...credentialHeader(credential), ...subjectTokenHeader(subjectToken) };
  const sent = [credential.apiKey, credential.bearer, subjectToken];
  const reply = await send$1(path, label, {
    baseUrl,
    headers: { "Content-Type": "application/json", ...auth },
    body: JSON.stringify(body),
    timeoutMs,
    ...fetch2 !== void 0 ? { fetch: fetch2 } : {}
  });
  if (reply.status < 200 || reply.status > 299) {
    throw new InvokeError(httpErrorMessage(label, reply.status), reply.status, reasonFromBody(reply.text, sent));
  }
  return reply.text;
}
async function send$1(path, label, args) {
  const { baseUrl, headers, body, timeoutMs } = args;
  assertSecureBaseUrl(baseUrl);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let response;
    try {
      response = await (args.fetch ?? fetch)(`${baseUrl}${path}`, {
        method: "POST",
        headers,
        body,
        redirect: "manual",
        signal: controller.signal,
        ...args.credentials !== void 0 ? { credentials: args.credentials } : {}
      });
    } catch (error) {
      if (error instanceof AttestedTlsError)
        throw error;
      throw new InvokeError(networkErrorMessage(label));
    }
    let text;
    try {
      text = await readBodyWithAbort(response, controller.signal);
    } catch {
      throw new InvokeError(networkErrorMessage(label));
    }
    return { status: response.status, headers: response.headers, text };
  } finally {
    clearTimeout(timeoutId);
  }
}
var DOMAIN = "t3n-tls-v2";
var NONCE_LEN = 32;
var SHA256_LEN = 32;
var BINDING_LEN = 32;
var MESSAGE_LEN = DOMAIN.length + SHA256_LEN + NONCE_LEN + BINDING_LEN;
var STATUS_BODY_LIMIT = 1024 * 1024;

// fonte/explicar.ts
var DID = /^did:t3n:[0-9a-f]{40}$/;
async function explicar(request, env) {
  let did = "";
  try {
    did = String((await request.json()).did || "");
  } catch {
  }
  if (!DID.test(did)) return Response.json({ ok: false, erro: "did inv\xE1lido" }, { status: 400 });
  const base = env.T3N_NODE || "https://cn-api.sg.testnet.t3n.terminal3.io";
  try {
    const r = await invoke({ baseUrl: base, apiKey: env.AGENTE_API_KEY, request: { contract_id: env.T3N_CONTRATO, contract_version: env.T3N_CONTRATO_VERSAO || "0.1.0", function_name: "conferir", pii_did: did, input: {} } });
    return Response.json({ ok: true, resultados: r.resultados ?? [], regras_versao: r.regras_versao });
  } catch (e) {
    return Response.json({ ok: false, erro: String(e?.message ?? e).slice(0, 200) }, { status: 502 });
  }
}
export {
  explicar
};
