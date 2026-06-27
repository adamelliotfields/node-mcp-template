# Architecture and Lifecycle

MCP is a stateful JSON-RPC protocol for connecting AI applications to focused capability servers. The architecture is intentionally asymmetric: hosts and clients control orchestration, while servers expose capabilities.

## Roles

- Host: the user-facing application. It owns model access, user identity, permissions, consent, policy, UI, and aggregation across multiple servers.
- Client: a protocol peer created by the host. In the stable protocol, one client usually maintains one session to one server.
- Server: a focused provider of prompts, resources, tools, and optional server-initiated requests.

Design servers as narrow adapters, not autonomous agents with broad authority. A server should know only what the client sends it and what its own backing system allows it to access.

## Message Types

MCP messages are JSON-RPC 2.0 messages encoded as UTF-8:
- Requests have `jsonrpc`, a non-null string or number `id`, `method`, and optional `params`.
- Responses echo the request `id` and contain either `result` or `error`.
- Notifications have `jsonrpc`, `method`, optional `params`, and no `id`; receivers must not respond.

Practical guidance:
- Generate unique request IDs per session.
- Do not rely on ordering when multiple requests are in flight.
- Make handlers idempotent where practical, especially over HTTP where retries can happen.
- Separate protocol errors from domain errors so models can recover from tool execution failures.

## Stable Session Lifecycle

The `2025-11-25` lifecycle has three phases:
1. Initialization.
2. Operation.
3. Shutdown.

During initialization:
- The client sends `initialize` with its preferred protocol version, client capabilities, and client info.
- The server returns the negotiated protocol version, server capabilities, server info, and optional instructions.
- The client sends `notifications/initialized` to indicate normal operation can begin.

Before initialization completes:
- The client should not send normal requests other than pings.
- The server should not send normal requests other than pings and logging.

If the server responds with a protocol version the client does not support, the client should disconnect rather than continuing ambiguously.

## Capability Negotiation

Capabilities are the contract for the session. If a feature is not advertised, do not use it.

Common server capabilities:
- `tools`: server supports `tools/list` and `tools/call`.
- `resources`: server supports resource discovery and reading; capabilities can include `subscribe` and `listChanged`.
- `prompts`: server supports prompt discovery and retrieval.
- `logging`: server can emit structured logs.
- `completions`: server can complete prompt/resource arguments.

Common client capabilities:
- `roots`: client can expose filesystem root boundaries.
- `elicitation`: client can ask the user for information or direct the user to a URL.

Production advice:
- Fail early if your application requires a missing capability.
- Degrade gracefully when optional capabilities are absent.
- Keep server `instructions` concise and operational. Clients and agents may use them as steering text.

## Timeouts and Cancellation

Every sent request should have a timeout. When the timeout expires, the sender should stop waiting and send a cancellation notification if supported by its SDK or transport.

Use separate timeout classes:
- Short timeouts for metadata discovery and list operations.
- Medium timeouts for ordinary reads and tool calls.
- Long but capped timeouts for expensive tools or streaming operations.

Progress notifications can justify extending a request-specific idle timer, but should not disable a maximum deadline.

## Shutdown

For stdio, the client should close the server stdin then terminate the process if needed. Servers may initiate shutdown by closing stdout and exiting.

For HTTP, shutdown is normally transport-level: closing connections or deleting a session if the server supports HTTP session termination.
