# Server Primitives

Servers expose three primary primitives: prompts, resources, and tools. Choosing the right primitive is the most important design decision in an MCP server.

## Control Model

- Prompts are user-controlled. Users explicitly choose them from UI affordances such as slash commands or menus.
- Resources are application-controlled. The host decides when and how to attach them as context.
- Tools are model-controlled. The model can request them as part of solving a task, usually with user approval for sensitive operations.

## Tools

Use tools for actions, computations, searches, mutations, and access patterns where the model should choose when to call something.

Good tool design:
- Names are stable, unique, concise, and use simple ASCII characters.
- Descriptions explain when to use the tool and what it returns.
- `inputSchema` is strict enough to prevent ambiguous calls.
- `outputSchema` is present when structured output matters.
- Side effects are explicit in the description and annotations.
- Results are small enough to be useful in model context.

For tools without parameters, prefer:

```json
{
  "type": "object",
  "additionalProperties": false
}
```

Tool results can include text, images, audio, resource links, embedded resources, and structured content. If you return `structuredContent`, also include a text representation for broader compatibility.

Error guidance:
- Use JSON-RPC errors for unknown tools, malformed requests, and protocol-level failures.
- Use `isError: true` tool results for domain failures the model can correct, such as invalid dates, missing business preconditions, or upstream API failures.

Security guidance:
- Validate all inputs at runtime, even if the schema is strict.
- Rate limit calls.
- Require user confirmation for destructive, expensive, external, or sensitive operations.
- Sanitize outputs before returning them to the model.
- Avoid returning secrets or unnecessarily large payloads.

## Resources

Use resources for readable context: files, docs, records, database schemas, search indexes, logs, traces, tickets, and domain state.

Good resource design:
- Use stable URIs.
- Include MIME types when known.
- Include `name`, `title`, and `description` for UI discovery.
- Use resource templates for parameterized access patterns.
- Use annotations to help clients prioritize and display context.

Resource capability options:
- `listChanged`: server can notify when available resources change.
- `subscribe`: client can subscribe to updates for individual resources.

URI guidance:
- Use `file://` for filesystem-like resources, even if virtual.
- Use `https://` only when the client can directly fetch the resource from the web.
- Use custom schemes for domain concepts such as `ticket://`, `db://`, or `trace://`, following URI syntax rules.

Avoid making `resources/list` return every possible object in a large system. Use templates, search tools, or pagination.

## Prompts

Use prompts for reusable workflows that users should intentionally invoke: code review, incident analysis, release note generation, onboarding walkthroughs, or domain-specific investigation playbooks.

Good prompt design:
- Keep names stable and machine-friendly.
- Use `title` and `description` for user-facing display.
- Use arguments for explicit customization.
- Validate required arguments before generating messages.
- Include embedded resources only when they are bounded and relevant.

Prompts can return user and assistant messages with text, image, audio, or embedded resource content. Treat prompt output as instruction-bearing content and defend against injection risks when it includes user-controlled or external data.

## List Changed Notifications

If a server advertises `listChanged`, send the matching notification when the available prompts, resources, or tools materially changes:
- `notifications/tools/list_changed`
- `notifications/resources/list_changed`
- `notifications/prompts/list_changed`

Do not spam list-change notifications for every internal update. Batch or debounce where appropriate.
