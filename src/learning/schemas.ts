import { z } from 'zod';
import { EXERCISE_TYPES, SKILLS } from './types';

const time = z.number().int().nonnegative();
const EntityId = z.string().min(1).max(64);
export const SourceContextSchema = z.object({
  type: z.enum(['dictionary', 'city', 'scene', 'article', 'song', 'radical', 'favorites', 'review', 'entry']),
  id: z.string().max(64),
});

export const ExposureSchema = z.object({
  kind: z.literal('exposure'),
  eventId: z.string().min(1).max(64),
  entityId: EntityId,
  what: z.enum(['opened', 'heard']),
  timestamp: time,
  sourceContext: SourceContextSchema.optional(),
});
export const EvidenceSchema = z.object({
  kind: z.literal('evidence'),
  eventId: z.string().min(1).max(64),
  entityId: EntityId,
  skill: z.enum(SKILLS),
  exerciseType: z.enum(EXERCISE_TYPES),
  timestamp: time,
  correct: z.boolean(),
  attempt: z.number().int().positive(),
  responseTimeMs: z.number().nonnegative().optional(),
  hintUsed: z.boolean(),
  revealed: z.boolean(),
  sessionId: z.string().max(64).optional(),
  sourceContext: SourceContextSchema.optional(),
});
export const LearningEventSchema = z.discriminatedUnion('kind', [ExposureSchema, EvidenceSchema]);

export const SkillStateSchema = z.object({
  key: z.string().max(128),
  entityId: EntityId,
  skill: z.enum(SKILLS),
  attempts: z.number().int().nonnegative(),
  correct: z.number().int().nonnegative(),
  wrong: z.number().int().nonnegative(),
  streak: z.number().int().nonnegative(),
  hints: z.number().int().nonnegative(),
  lastSeenAt: time,
  lastCorrectAt: time.nullable(),
  lastWrongAt: time.nullable(),
  dueAt: time.nullable(),
  lastContext: SourceContextSchema.optional(),
  updatedAt: time,
});

export const SavedSessionSchema = z.object({
  id: z.string().min(1).max(64),
  createdAt: time,
  updatedAt: time,
  finishedAt: time.nullable(),
  plan: z.object({ mode: z.string().max(32), id: z.string().max(64).optional(), size: z.number().int().positive().max(200), seed: z.number() }),
  queue: z.array(z.string().max(160)).max(400),
  position: z.number().int().nonnegative(),
  answers: z.array(z.object({ key: z.string().max(160), entityId: EntityId, skill: z.enum(SKILLS), correct: z.boolean(), independent: z.boolean() })).max(800),
  activeMs: z.number().nonnegative().optional(),
});
