import { z } from 'zod';
import { AppError } from '../../lib/error';

const designerIdSchema = z.coerce
  .number()
  .int({ error: '유효하지 않은 id입니다.' })
  .positive({ error: '유효하지 않은 id입니다.' });

const designerListQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int({ error: 'limit은 1 이상이어야 합니다.' })
    .positive({ error: 'limit은 1 이상이어야 합니다.' }),
  cursor: z.string().min(1).optional(),
});

const designerIdParamSchema = z.object({
  id: designerIdSchema,
});

const calendarBlockIdParamSchema = z.object({
  id: designerIdSchema,
  blockId: designerIdSchema,
});

const designerCursorSchema = z.object({
  id: z.string().min(1, { error: '유효하지 않은 cursor입니다.' }),
  createdAt: z.iso.datetime({ error: '유효하지 않은 cursor입니다.' }),
});

const designerProfileBodySchema = z.object({
  nickname: z
    .string({ error: 'nickname이 필요합니다.' })
    .min(1, { error: 'nickname이 필요합니다.' }),
});

const createDesignerBodySchema = designerProfileBodySchema;

const cancelPolicySchema = z.enum(['ALWAYS', 'BEFORE_DAYS', 'NO_REFUND', 'MANUAL'], {
  error: 'cancelPolicy가 올바르지 않습니다.',
});

const updateDesignerBodySchema = z
  .object({
    nickname: z.string().min(1, { error: 'nickname이 필요합니다.' }).optional(),
    cancelPolicy: cancelPolicySchema.optional(),
    cancelBeforeDays: z
      .number()
      .int({ error: 'cancelBeforeDays는 정수여야 합니다.' })
      .positive({ error: 'cancelBeforeDays는 1 이상이어야 합니다.' })
      .nullable()
      .optional(),
    cancelNotice: z
      .string()
      .max(500, { error: 'cancelNotice는 500자 이하여야 합니다.' })
      .nullable()
      .optional(),
  })
  .superRefine((body, ctx) => {
    if (
      body.nickname === undefined &&
      body.cancelPolicy === undefined &&
      body.cancelBeforeDays === undefined &&
      body.cancelNotice === undefined
    ) {
      ctx.addIssue({
        code: 'custom',
        message: '수정할 필드가 없습니다.',
      });
    }
  });

const timeOfDaySchema = z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/, {
  error: '시각은 HH:mm 형식이어야 합니다.',
});

const weeklyScheduleItemSchema = z
  .object({
    weekday: z
      .number()
      .int({ error: 'weekday는 0(일)~6(토) 정수여야 합니다.' })
      .min(0, { error: 'weekday는 0(일)~6(토) 정수여야 합니다.' })
      .max(6, { error: 'weekday는 0(일)~6(토) 정수여야 합니다.' }),
    startTime: timeOfDaySchema,
    endTime: timeOfDaySchema,
  })
  .refine((row) => row.startTime < row.endTime, {
    error: 'endTime은 startTime보다 이후여야 합니다.',
  });

const putWeeklySchedulesBodySchema = z.object({
  schedules: z.array(weeklyScheduleItemSchema),
});

const scheduleExceptionItemSchema = z
  .object({
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, { error: 'date는 YYYY-MM-DD 형식이어야 합니다.' }),
    type: z.enum(['CLOSED', 'CUSTOM_HOURS']),
    startTime: timeOfDaySchema.optional(),
    endTime: timeOfDaySchema.optional(),
    memo: z.string().max(500).optional(),
  })
  .superRefine((row, ctx) => {
    if (row.type === 'CUSTOM_HOURS') {
      if (!row.startTime || !row.endTime) {
        ctx.addIssue({
          code: 'custom',
          message: 'CUSTOM_HOURS는 startTime·endTime이 필요합니다.',
        });
        return;
      }
      if (row.startTime >= row.endTime) {
        ctx.addIssue({
          code: 'custom',
          message: 'endTime은 startTime보다 이후여야 합니다.',
        });
      }
    }
  });

const putScheduleExceptionsBodySchema = z.object({
  exceptions: z.array(scheduleExceptionItemSchema).min(1, {
    error: 'exceptions가 비어 있습니다.',
  }),
});

const createCalendarBlockBodySchema = z
  .object({
    type: z.enum(['EXTERNAL_BOOKING', 'TIME_OFF', 'ETC']),
    startAt: z.iso.datetime({ error: 'startAt은 ISO datetime이어야 합니다.' }),
    endAt: z.iso.datetime({ error: 'endAt은 ISO datetime이어야 합니다.' }),
    memo: z.string().max(500).optional(),
  })
  .refine((row) => new Date(row.startAt).getTime() < new Date(row.endAt).getTime(), {
    error: 'endAt은 startAt보다 이후여야 합니다.',
  });

const parseWithZod = <T>(schema: z.ZodType<T>, data: unknown): T => {
  const result = schema.safeParse(data);
  if (!result.success) {
    const message = result.error.issues[0]?.message ?? '유효하지 않은 요청입니다.';
    throw new AppError(message, 400, 'VALIDATION_FAILED');
  }
  return result.data;
};

type DesignerListQuery = z.infer<typeof designerListQuerySchema>;
type DesignerIdParam = z.infer<typeof designerIdParamSchema>;
type CalendarBlockIdParam = z.infer<typeof calendarBlockIdParamSchema>;
type DesignerCursor = z.infer<typeof designerCursorSchema>;
type CreateDesignerBody = z.infer<typeof createDesignerBodySchema>;
type UpdateDesignerBody = z.infer<typeof updateDesignerBodySchema>;
type CancelPolicyValue = z.infer<typeof cancelPolicySchema>;
type PutWeeklySchedulesBody = z.infer<typeof putWeeklySchedulesBodySchema>;
type PutScheduleExceptionsBody = z.infer<typeof putScheduleExceptionsBodySchema>;
type CreateCalendarBlockBody = z.infer<typeof createCalendarBlockBodySchema>;

export {
  designerIdSchema,
  designerListQuerySchema,
  designerIdParamSchema,
  calendarBlockIdParamSchema,
  designerCursorSchema,
  createDesignerBodySchema,
  updateDesignerBodySchema,
  cancelPolicySchema,
  putWeeklySchedulesBodySchema,
  putScheduleExceptionsBodySchema,
  createCalendarBlockBodySchema,
  parseWithZod,
};
export type {
  DesignerListQuery,
  DesignerIdParam,
  CalendarBlockIdParam,
  DesignerCursor,
  CreateDesignerBody,
  UpdateDesignerBody,
  CancelPolicyValue,
  PutWeeklySchedulesBody,
  PutScheduleExceptionsBody,
  CreateCalendarBlockBody,
};
