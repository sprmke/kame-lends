/**
 * The feature schemas are written once in Gemini's OpenAPI subset (uppercase
 * types, `nullable`). Claude and OpenAI take strict JSON Schema, which needs
 * every property listed in `required` and `additionalProperties: false`.
 * A property that was optional becomes nullable instead.
 */
type SchemaNode = {
  type?: string;
  description?: string;
  enum?: unknown[];
  nullable?: boolean;
  properties?: Record<string, SchemaNode>;
  required?: string[];
  items?: SchemaNode;
};

function convert(node: SchemaNode, forceNullable: boolean) {
  const type = node.type?.toLowerCase();
  const out: Record<string, unknown> = {};
  if (type) out.type = type;
  if (node.description) out.description = node.description;
  if (node.enum) out.enum = node.enum;
  if (type === "object") {
    const properties = node.properties ?? {};
    const required = new Set(node.required ?? []);
    out.properties = Object.fromEntries(
      Object.entries(properties).map(([name, child]) => [
        name,
        convert(child, !required.has(name)),
      ]),
    );
    out.required = Object.keys(properties);
    out.additionalProperties = false;
  }
  if (type === "array" && node.items) out.items = convert(node.items, false);
  return node.nullable === true || forceNullable
    ? { anyOf: [out, { type: "null" }] }
    : out;
}

export function toStrictJsonSchema(
  schema: Record<string, unknown>,
): Record<string, unknown> {
  return convert(schema as SchemaNode, false);
}
