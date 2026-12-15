import { z } from 'zod';
import { AppError } from '../../lib/error';

const notificationIdSchema = z.coerce
  .number()
  .int({ error: '유효하지 않은 id입니다.' })
  .positive({ error: '유효하지 않은 id입니다.' });

const notificationListQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int({ error: 'limit은 1 이상이어야 합니다.' })
    .positive({ error: 'limit은 1 이상이어야 합니다.' })
    .max(100, { error: 'limit은 100 이하여야 합니다.' }),
  cursor: z.string().min(1).optional(),
  status: z.enum(['READ', 'UNREAD']).optional(),
});

const notificationIdParamSchema = z.object({
  id: notificationIdSchema,
});

/** NotificationRecipient.id (PostgreSQL BIGINT / signed 63-bit) */
const PG_BIGINT_MAX = 9223372036854775807n;

const notificationCursorIdSchema = z
  .string()
  .regex(/^[1-9]\d*$/, { error: '유효하지 않은 cursor입니다.' })
  .refine(
    (value) => {
      try {
        const id = BigInt(value);
        return id <= PG_BIGINT_MAX;
      } catch {
        return false;
      }
    },
    { error: '유효하지 않은 cursor입니다.' },
  );

const notificationCursorSchema = z.object({
  id: notificationCursorIdSchema,
  createdAt: z.iso.datetime({ error: '유효하지 않은 cursor입니다.' }),
});

const broadcastBodySchema = z.object({
  content: z
    .string({ error: 'content가 필요합니다.' })
    .trim()
    .min(1, { error: 'content가 필요합니다.' })
    .max(2000, { error: 'content는 2000자 이하여야 합니다.' }),
  audience: z.enum(['CLIENT', 'DESIGNER', 'ALL'], {
    error: 'audience는 CLIENT, DESIGNER, ALL 중 하나여야 합니다.',
  }),
});

const parseWithZod = <T>(schema: z.ZodType<T>, data: unknown): T => {
  const result = schema.safeParse(data);
  if (!result.success) {
    const message = result.error.issues[0]?.message ?? '유효하지 않은 요청입니다.';
    throw new AppError(message, 400, 'VALIDATION_FAILED');
  }
  return result.data;
};

type NotificationListQuery = z.infer<typeof notificationListQuerySchema>;
type NotificationIdParam = z.infer<typeof notificationIdParamSchema>;
type NotificationCursor = z.infer<typeof notificationCursorSchema>;
type BroadcastBody = z.infer<typeof broadcastBodySchema>;

export {
  notificationListQuerySchema,
  notificationIdParamSchema,
  notificationCursorSchema,
  broadcastBodySchema,
  parseWithZod,
};
export type { NotificationListQuery, NotificationIdParam, NotificationCursor, BroadcastBody };
