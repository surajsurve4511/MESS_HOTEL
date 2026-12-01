# Documentation workflow

Prepared by Codex, 2 October 2026.

## Tool choice

Use [TypeDoc](https://typedoc.org/) to generate HTML developer reference from exported TypeScript types and TSDoc/JSDoc-style comments. It also accepts selected external Markdown documents, which lets the reference and maintained handbook appear together. The configuration is `typedoc.json`; its entrypoints are an explicit scope, not an indiscriminate scan of private files.

Use explicit API contracts and [OpenAPI](https://spec.openapis.org/oas/v3.0.3.html) for HTTP endpoints as they are hardened. TypeDoc alone cannot infer request authorization, response status, provider callbacks or transactional guarantees. An OpenAPI generator/UI is a later contract-integration task; this restructuring does not publish an invented all-routes specification.

The business/SRS documents are authored and versioned. Keep accepted business policies, pricing assumptions and operator guides out of generated function prose. No second docs-site framework is required for the first handbook.

The first scoped [OpenAPI contract](../api/foundation.openapi.json) now describes owner-only closure discovery. It is maintained alongside shared response validation, not an automatically generated all-routes claim. A documentation check compares its counter keys with the runtime contract.

## Function comments

Document exported business functions with a concise purpose, parameters, return value, relevant failure behaviour and a synthetic example. Explain the meaningful rule and its boundaries. Use `@remarks` for context and link requirement IDs in prose where a rule actually implements them; a link is not proof of completion.

```ts
/**
 * Convert a decimal rupee price to integer paise.
 * @param value - Decimal text; at most two fractional digits.
 * @returns Integer paise in the permitted range.
 * @throws Error when syntax, precision or range is invalid.
 * @example
 * priceToPaise('250.50') // 25050
 */
```

Use interfaces/types for structured inputs and outputs, rather than repeating their shape in comments. Comments describe behaviour; runtime validation still checks actual input. Record historical/legacy limitations explicitly. Never put keys, passwords, real guest/member data or private tokens in examples.

## Commands and maintenance

```sh
npm run docs:check
npm run docs:build
```

Open `docs/generated/index.html` manually. Generated HTML is ignored and may be rebuilt; edit the Markdown/comments and configuration rather than its output. Add relevant pure modules to TypeDoc as their boundaries stabilize. Do not import/execute server entrypoints to discover API metadata, since that can open connections or perform side effects.

`docs:check` checks active local document links and SRS reference consistency. Archived historical documents are excluded from the current-policy link gate. Generated pages must never be treated as a runtime acceptance report. A change in business behaviour must update the requirement/decision, implementation, acceptance evidence and user guide together.
