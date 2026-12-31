import { z } from 'zod'
import { restoreOptionalFields, toStrictJsonSchema } from './codex-output-schema.js'

const ReportSchema = z.object({
  summary: z.string(),
  changedFiles: z.array(z.string()),
  handoff: z.object({ to: z.string(), evidence: z.array(z.string()).optional() }).optional(),
  attachments: z.array(z.object({ path: z.string(), caption: z.string().optional() })).optional(),
  note: z.string().nullable(),
})

type ObjectSchemaType = { properties?: Record<string, unknown>; required?: string[]; additionalProperties?: boolean; anyOf?: unknown[]; items?: unknown }

function collectObjects(schema: unknown, found: ObjectSchemaType[] = []): ObjectSchemaType[] {
  if (Array.isArray(schema)) schema.forEach((item) => collectObjects(item, found))
  else if (typeof schema === 'object' && schema !== null) {
    if ('properties' in schema) found.push(schema as ObjectSchemaType)
    Object.values(schema).forEach((value) => collectObjects(value, found))
  }
  return found
}

describe('Codex strict output schema', () => {
  const jsonSchema = z.toJSONSchema(ReportSchema)

  it('should list every property as required in every object when the schema has optional fields', () => {
    const objects = collectObjects(toStrictJsonSchema(jsonSchema))

    expect(objects.length).toBeGreaterThanOrEqual(3)
    for (const objectSchema of objects) {
      expect(objectSchema.required).toEqual(Object.keys(objectSchema.properties ?? {}))
      expect(objectSchema.additionalProperties).toBe(false)
    }
  })

  it('should give back an answer the original schema accepts when the model fills optional fields with null', () => {
    const answer = {
      summary: 'ok',
      changedFiles: [],
      handoff: null,
      attachments: [{ path: '/a.png', caption: null }],
      note: null,
    }

    const restored = restoreOptionalFields(answer, jsonSchema)

    expect(ReportSchema.parse(restored)).toEqual({ summary: 'ok', changedFiles: [], attachments: [{ path: '/a.png' }], note: null })
  })
})
