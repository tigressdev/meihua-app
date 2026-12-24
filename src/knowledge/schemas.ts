import { z } from 'zod';
import { FUTURE_NODE_TYPES, FUTURE_RELATION_TYPES, NODE_TYPES, RELATION_TYPES } from './types';

/** Contracts for relations that arrive from outside (editorial packs) and for the exported graph. */
export const EdgeSchema = z
  .object({
    id: z.string(),
    source: z.string().min(1),
    target: z.string().min(1),
    type: z.enum([...RELATION_TYPES, ...FUTURE_RELATION_TYPES]),
    origin: z.enum(['source', 'derived', 'editorial']),
    sourceReference: z.string().min(1),
    ruleId: z.string().optional(),
    status: z.enum(['approved', 'derived', 'pending']),
  })
  .refine((e) => e.id === `${e.source}|${e.type}|${e.target}`, { message: 'id must be source|type|target' })
  .refine((e) => e.source !== e.target, { message: 'a relation needs two different ends' })
  .refine((e) => (e.origin === 'derived') === (e.status === 'derived'), { message: 'derived relations are marked derived, and only those' })
  .refine((e) => e.origin !== 'derived' || !!e.ruleId, { message: 'a derived relation names its rule' });

export const NodeSchema = z.object({
  id: z.string().min(1),
  type: z.enum([...NODE_TYPES, ...FUTURE_NODE_TYPES]),
  zh: z.string(),
  text: z.object({ 'pt-BR': z.string().min(1), en: z.string().min(1), 'zh-CN': z.string().min(1) }).optional(),
  path: z.string().startsWith('/').optional(),
});
