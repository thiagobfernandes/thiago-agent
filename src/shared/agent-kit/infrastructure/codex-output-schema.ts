type JsonSchemaType = { [key: string]: unknown }

// O modo estrito da OpenAI exige todo campo em `required`: o opcional vira obrigatório que aceita null.
export function toStrictJsonSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toStrictJsonSchema)
  if (!isSchemaObject(schema)) return schema
  const strict: JsonSchemaType = Object.fromEntries(Object.entries(schema).map(([key, value]) => [key, toStrictJsonSchema(value)]))
  if (!isSchemaObject(strict.properties)) return strict
  const required = new Set(readRequired(schema))
  const properties = strict.properties
  strict.properties = Object.fromEntries(
    Object.entries(properties).map(([name, property]) => [name, required.has(name) ? property : { anyOf: [property, { type: 'null' }] }]),
  )
  strict.required = Object.keys(properties)
  strict.additionalProperties = false
  return strict
}

// Na volta, o null de um campo que era opcional vira ausência, para o schema Zod original validar como antes.
export function restoreOptionalFields(value: unknown, schema: unknown): unknown {
  if (!isSchemaObject(schema)) return value
  if (Array.isArray(value)) return isSchemaObject(schema.items) ? value.map((item) => restoreOptionalFields(item, schema.items)) : value
  if (!isSchemaObject(value) || !isSchemaObject(schema.properties)) return value
  const required = new Set(readRequired(schema))
  const properties = schema.properties
  return Object.fromEntries(
    Object.entries(value)
      .filter(([name, field]) => !(field === null && !required.has(name)))
      .map(([name, field]) => [name, restoreOptionalFields(field, properties[name])]),
  )
}

function readRequired(schema: JsonSchemaType): string[] {
  return Array.isArray(schema.required) ? schema.required.filter((name): name is string => typeof name === 'string') : []
}

function isSchemaObject(value: unknown): value is JsonSchemaType {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
