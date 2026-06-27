# Start Here

These notes serve as a practical reference for building production-grade Model Context Protocol (MCP) clients and servers. They are based on the `2025-11-25` specification.

## Information Architecture

- `01-architecture-and-lifecycle.md`: mental model, roles, JSON-RPC sessions, capability negotiation, and request lifecycle.
- `02-transports-and-authorization.md`: stdio, Streamable HTTP, sessions, headers, OAuth, and deployment choices.
- `03-server-primitives.md`: how to design tools, resources, and prompts.
- `04-client-features.md`: roots, sampling, elicitation, and what clients must mediate.
- `05-security-and-trust.md`: security boundaries, approval UX, token handling, filesystem safety, and untrusted content.

## Core Model

MCP has three different jobs that are easy to conflate:
- A host is the user-facing application that owns policy, model access, approval UX, and orchestration.
- A client is one isolated protocol connection from the host to one server.
- A server exposes focused context and capabilities through resources, prompts, and tools.

Servers should be small, composable, and unable to see the whole conversation unless the host deliberately sends context. A server should not assume it can inspect other servers, choose the model, or bypass user consent.

## Stable Baseline

For production work in this template, assume the `2025-11-25` protocol:
- JSON-RPC 2.0 messages over stdio or Streamable HTTP.
- An `initialize` request starts the session.
- Client and server exchange protocol versions, capabilities, and implementation metadata.
- The client sends `notifications/initialized` before normal operation.
- Optional features must be declared before use.

## Choosing What To Expose

Use this rule of thumb:
- Use a prompt when the user should explicitly choose a reusable workflow or instruction.
- Use a resource when the application should attach readable context.
- Use a tool when the model may request an action or computation.
- Use roots when the client needs to communicate filesystem boundaries to the server.
- Use elicitation when a server needs more user input during an operation.
- Use sampling only for existing `2025-11-25` integrations that already depend on it; the draft spec deprecates it as of protocol version `2026-07-28`.

## Production Bias

Production-grade MCP applications need more than valid protocol messages:
- Treat every server, model output, tool argument, resource URI, icon URL, and metadata value as untrusted.
- Keep capabilities narrow and explicit.
- Validate schemas and inputs at the boundary.
- Use timeouts, cancellation, pagination, and rate limits.
- Surface clear user consent for sensitive tool calls, roots, URL navigation, and remote authorization.
- Log enough for audit and debugging without logging secrets or sensitive content.
