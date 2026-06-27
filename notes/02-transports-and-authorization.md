# Transports and Authorization

MCP is transport-agnostic at the JSON-RPC layer, but production behavior differs sharply between stdio and HTTP.

## Transport Selection

Use stdio when:
- The server runs locally as a child process.
- You want the simplest deployment and strongest local isolation.
- Credentials can be provided through environment variables, config files, or OS credential stores.
- The host controls server process lifetime.

Use Streamable HTTP when:
- The server is remote or shared by many clients.
- You need browser or service access over a network.
- You need OAuth-style authorization, HTTP observability, load balancing, or independent server scaling.
- The server may maintain multiple concurrent sessions.

## Stdio Rules

In stdio mode:
- The client launches the server process.
- Client writes JSON-RPC messages to server stdin.
- Server writes JSON-RPC messages to stdout.
- Messages are newline-delimited and must not contain embedded newlines.
- stdout must contain only valid MCP messages.

Most stdio bugs are caused by accidental stdout logging. Route all logging and diagnostics to stderr or a file.

## Streamable HTTP Rules

In Streamable HTTP mode:
- The server exposes one MCP endpoint supporting POST and optionally GET.
- Every client-to-server JSON-RPC message is sent as a POST body.
- Clients must accept both `application/json` and `text/event-stream` for request responses.
- Servers may return one JSON response or open an SSE stream.
- Clients may open GET SSE streams to receive server-originated requests and notifications.

Production servers should validate `Origin`, bind local servers to localhost, and require authentication for network-accessible endpoints.

## HTTP Sessions

HTTP servers may assign `MCP-Session-Id` during initialization. If returned, the client must send it on later HTTP requests.

Implementation notes:
- Generate session IDs with high entropy.
- Treat session IDs like bearer credentials.
- Return `400` for missing required session IDs.
- Return `404` for expired sessions so clients know to initialize again.
- Allow DELETE for explicit session cleanup when feasible.

HTTP clients must also send `MCP-Protocol-Version` after version negotiation.

## Authorization Model

Authorization in MCP is for HTTP transports. Stdio servers should not implement the MCP OAuth flow; they should obtain credentials from the local environment.

For HTTP, a protected MCP server acts as an OAuth resource server. The MCP client acts as an OAuth client. The authorization server may be the same service as the MCP server or a separate identity provider.

Core production requirements:
- Protected MCP servers publish OAuth Protected Resource Metadata.
- Clients discover authorization servers from `WWW-Authenticate` or well-known metadata.
- Authorization servers provide OAuth metadata or OpenID Connect discovery.
- Clients use PKCE and refuse flows where PKCE support cannot be verified.
- Clients include a `resource` parameter in authorization and token requests.
- Clients send access tokens with `Authorization: Bearer <token>` on every HTTP request.
- Servers validate token audience and must reject tokens not intended for that MCP server.
- Servers must not pass client bearer tokens through to upstream APIs.

## Scope Strategy

Clients should prefer scopes from the `WWW-Authenticate` challenge. If absent, they can use scopes advertised by protected resource metadata. At runtime, `403` with `insufficient_scope` can trigger step-up authorization.

Avoid infinite authorization loops. Track retries for the same resource and operation and stop after a small number of attempts.

## Client Registration

The spec supports several registration patterns. Pick based on deployment:

- Pre-registration: best for enterprise or controlled integrations.
- Client ID Metadata Documents: useful for open ecosystems where clients identify themselves with an HTTPS metadata URL.
- Dynamic Client Registration: fallback or compatibility option when supported.

For public clients, assume local callback redirect risks and display redirect hostnames clearly during user consent.
