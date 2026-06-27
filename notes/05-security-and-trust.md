# Security and Trust

MCP connects model-driven behavior to real data and actions. The safe default is to treat every boundary crossing as untrusted until explicitly validated and authorized.

## Trust Boundaries

- Servers do not get the whole conversation by default.
- Servers do not get access to other servers by default.
- Servers do not choose or directly call the user's model unless the client grants sampling.
- Clients should not assume server-provided descriptions, annotations, icons, or schemas are honest.
- Models should not be trusted to choose safe tool arguments without policy and user mediation.

## Human Approval

Use human-in-the-loop controls for:
- Destructive tool calls.
- File writes or external API mutations.
- Expensive operations.
- Data exfiltration risks, such as sending file contents to a remote service.
- Sampling requests that include sensitive context.
- URL elicitation navigation.
- Exposing filesystem roots.

Approval UI should show the server name, tool name, arguments, expected effect, and destination system when applicable.

## Prompt Injection and Context Poisoning

Resources, prompt arguments, tool outputs, and external API data can contain malicious instructions. Clients and agents should distinguish data from instructions.

Mitigations:
- Label untrusted content clearly in prompts sent to models.
- Prefer structured fields over free-form text when possible.
- Keep server instructions short and scoped.
- Do not let resource contents override host policy.
- Validate or summarize large untrusted content before using it in high-authority workflows.

## Filesystem Safety

For filesystem-like servers:
- Resolve paths before checking boundaries.
- Reject traversal outside roots.
- Decide how to handle symlinks explicitly.
- Avoid following links into sensitive locations unless intended.
- Use allowlists for writable file types or directories when possible.
- Treat `file://` URIs as identifiers, not proof of safe local access.

## HTTP Security

For Streamable HTTP servers:
- Validate `Origin` to defend against DNS rebinding.
- Bind local development servers to `127.0.0.1` unless remote access is intended.
- Require authentication for network-accessible servers.
- Use HTTPS in production.
- Generate high-entropy session IDs.
- Validate `MCP-Protocol-Version` and reject unsupported versions.
- Return clear 401, 403, 400, and 404 errors for auth and session failures.

## Token Safety

- Store tokens securely.
- Send bearer tokens only in the `Authorization` header.
- Never put tokens in query strings.
- Validate token audience on the server.
- Do not accept tokens issued for other resources.
- Do not pass MCP client tokens through to upstream APIs.
- Redact tokens from logs, traces, errors, resources, and tool outputs.

## Icons and Metadata

Icon URLs and metadata are untrusted. Clients that render icons should:
- Allow only safe schemes such as HTTPS and carefully handled data URIs.
- Fetch without credentials.
- Enforce size and content-type limits.
- Avoid cross-origin tracking where possible.
- Treat SVG and other active formats with caution.
