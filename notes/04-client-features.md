# Client Features

Client features let servers ask the host for controlled access to user context, model calls, and user input. These features are powerful because they cross the security boundary from server to host.

## Roots

Roots let a client tell a server which filesystem areas are in scope. They are not a complete sandbox by themselves; they are a protocol-level declaration of allowed boundaries.

Client responsibilities:
- Ask user consent before exposing roots.
- Expose only `file://` roots in the stable protocol.
- Validate and normalize root URIs.
- Notify with `notifications/roots/list_changed` when roots change if `listChanged` was declared.

Server responsibilities:
- Request roots only if the client declared `roots`.
- Treat roots as maximum boundaries, not suggestions.
- Reject paths outside roots after resolving symlinks and relative segments.
- Handle roots disappearing or changing during a session.

## Elicitation

Elicitation lets a server request additional user input through the client.

Form mode is for non-secret structured input:
- Usernames.
- Preferences.
- Search filters.
- Confirmation details.
- Contact or profile data when appropriate.

URL mode is for sensitive or out-of-band interactions:
- API keys.
- OAuth with a third-party service used by the server.
- Payments.
- Workflows where the MCP client must not see entered data.

Client responsibilities:
- Show which server is asking.
- Allow decline and cancellation.
- For form mode, let the user review and edit responses.
- For URL mode, show the destination host before navigation.
- Ignore unknown or duplicate URL elicitation completion notifications.

Server responsibilities:
- Never request passwords, API keys, access tokens, or payment credentials through form mode.
- Use simple flat schemas for form mode.
- Include clear human-readable reasons in `message`.
- Use unique `elicitationId` values for URL mode.
- Provide a manual recovery path if completion notification is lost.

## Sampling

> Sampling is deprecated in the draft protocol as of `2026-07-28`. Treat this section as guidance for existing `2025-11-25` integrations only. New implementations should prefer direct integration with a LLM provider.

Sampling lets a server request an LLM call through the client. This keeps model credentials, model choice, user approval, and policy with the host.

Use sampling when a server needs model reasoning inside a larger server workflow, for example:
- Summarizing retrieved records before returning a tool result.
- Classifying user-provided content.
- Generating a plan that the server will validate before acting.
- Running a bounded tool loop owned by the server.

Client responsibilities:
- Declare `sampling` only when the host can safely mediate model calls.
- Present sampling requests for user review when appropriate.
- Let users edit or reject prompts and generated responses.
- Apply model policy, provider routing, rate limits, and logging.
- Treat model hints as advisory, not binding.

Server responsibilities:
- Do not send sampling requests unless the client declared support.
- Provide bounded prompts and `maxTokens`.
- Avoid relying on exact model names; use model preferences and hints.
- Put hard caps on multi-turn sampling loops.

Sampling with tools requires stricter message ordering: every assistant tool-use block must be followed by user tool-result blocks matching every tool-use ID before the conversation continues.

## Client UX Principle

The client is the user's security representative. It should make server requests understandable before authority or data crosses the boundary.
