import { z } from 'zod';
import { AppError } from '../../lib/error';
import { isValidRegionPair, isValidRegionSido } from '../../lib/regions';

const designerIdSchema = z.coerce
  .number()
  .int({ error: '유효하지 않은 id입니다.' })
  .positive({ error: '유효하지 않은 id입니다.' });

const designerListQuerySchema = z
  .object({
    limit: z.coerce
      .number()
      .int({ error: 'limit은 1 이상이어야 합니다.' })
      .positive({ error: 'limit은 1 이상이어야 합니다.' }),
    cursor: z.string().min(1).optional(),
    q: z.string().trim().min(1).optional(),
    regionSido: z.string().min(1).optional(),
    regionSigungu: z.string().min(1).optional(),
  })
  .superRefine((query, ctx) => {
    if (query.regionSigungu && !query.regionSido) {
      ctx.addIssue({
        code: 'custom',
        message: 'regionSigungu를 쓰려면 regionSido가 필요합니다.',
      });
      return;
    }
    if (query.regionSido && !isValidRegionSido(query.regionSido)) {
      ctx.addIssue({
        code: 'custom',
        message: '유효하지 않은 regionSido입니다.',
      });
      return;
    }
    if (
      query.regionSido &&
      query.regionSigungu &&
      !isValidRegionPair(query.regionSido, query.regionSigungu)
    ) {
      ctx.addIssue({
        code: 'custom',
        message: '유효하지 않은 지역입니다.',
      });
    }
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

const regionValueSchema = z.string().min(1, { error: '지역 값이 비어 있습니다.' });

type RegionPairInput = {
  regionSido?: string | null;
  regionSigungu?: string | null;
};

/** regionSido·regionSigungu는 함께 보내거나 둘 다 생략. 둘 다 null이면 지역 해제. 값이 있으면 allowlist 검증. */
const addRegionPairIssues = (body: RegionPairInput, ctx: z.RefinementCtx): void => {
  const hasSido = body.regionSido !== undefined;
  const hasSigungu = body.regionSigungu !== undefined;
  if (hasSido !== hasSigungu) {
    ctx.addIssue({
      code: 'custom',
      message: 'regionSido와 regionSigungu는 함께 보내야 합니다.',
    });
    return;
  }
  if (!hasSido) {
    return;
  }
  if (body.regionSido === null && body.regionSigungu === null) {
    return;
  }
  const sido = body.regionSido;
  const sigungu = body.regionSigungu;
  if (sido === null || sigungu === null || sido === undefined || sigungu === undefined) {
    ctx.addIssue({
      code: 'custom',
      message: 'regionSido와 regionSigungu는 함께 보내야 합니다.',
    });
    return;
  }
  if (!isValidRegionPair(sido, sigungu)) {
    ctx.addIssue({
      code: 'custom',
      message: '유효하지 않은 지역입니다.',
    });
  }
};

const regionPairFields = {
  regionSido: z.union([regionValueSchema, z.null()]).optional(),
  regionSigungu: z.union([regionValueSchema, z.null()]).optional(),
};

const designerProfileBodySchema = z
  .object({
    nickname: z
      .string({ error: 'nickname이 필요합니다.' })
      .min(1, { error: 'nickname이 필요합니다.' }),
    ...regionPairFields,
  })
  .superRefine(addRegionPairIssues);

const createDesignerBodySchema = designerProfileBodySchema;

/** `BEFORE_DAYS` 기한 범위 1~14일 ([OD-14](../../../docs/OPEN-DECISIONS.md)). FE 셀렉트와 같다. */
const CANCEL_BEFORE_DAYS_MAX = 14;

const cancelPolicySchema = z.enum(['ALWAYS', 'BEFORE_DAYS', 'NO_REFUND', 'MANUAL'], {
  error: 'cancelPolicy가 올바르지 않습니다.',
});

const updateDesignerStatusBodySchema = z.object({
  status: z.enum(['ACTIVE', 'INACTIVE'], {
    error: 'status는 ACTIVE 또는 INACTIVE여야 합니다.',
  }),
});

const updateDesignerBodySchema = z
  .object({
    nickname: z.string().min(1, { error: 'nickname이 필요합니다.' }).optional(),
    ...regionPairFields,
    cancelPolicy: cancelPolicySchema.optional(),
    cancelBeforeDays: z
      .number()
      .int({ error: 'cancelBeforeDays는 정수여야 합니다.' })
      .positive({ error: 'cancelBeforeDays는 1 이상이어야 합니다.' })
      .max(CANCEL_BEFORE_DAYS_MAX, {
        error: `cancelBeforeDays는 ${String(CANCEL_BEFORE_DAYS_MAX)} 이하여야 합니다.`,
      })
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
      body.regionSido === undefined &&
      body.regionSigungu === undefined &&
      body.cancelPolicy === undefined &&
      body.cancelBeforeDays === undefined &&
      body.cancelNotice === undefined
    ) {
      ctx.addIssue({
        code: 'custom',
        message: '수정할 필드가 없습니다.',
      });
      return;
    }
    addRegionPairIssues(body, ctx);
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

/** `2026-02-31`처럼 형식만 맞고 달력에 없는 날짜를 거른다 (Date.UTC는 넘친 날을 다음 달로 넘긴다). */
const isCalendarDate = (value: string): boolean => {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
};

const ymdDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { error: 'date는 YYYY-MM-DD 형식이어야 합니다.' })
  .refine(isCalendarDate, { error: '존재하지 않는 날짜입니다.' });

const scheduleExceptionsQuerySchema = z
  .object({
    from: ymdDateSchema.optional(),
    to: ymdDateSchema.optional(),
  })
  .superRefine((query, ctx) => {
    if (query.from && query.to && query.from > query.to) {
      ctx.addIssue({
        code: 'custom',
        message: 'from은 to보다 이후일 수 없습니다.',
      });
    }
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
type UpdateDesignerStatusBody = z.infer<typeof updateDesignerStatusBodySchema>;
type CancelPolicyValue = z.infer<typeof cancelPolicySchema>;
type PutWeeklySchedulesBody = z.infer<typeof putWeeklySchedulesBodySchema>;
type PutScheduleExceptionsBody = z.infer<typeof putScheduleExceptionsBodySchema>;
type ScheduleExceptionsQuery = z.infer<typeof scheduleExceptionsQuerySchema>;
type CreateCalendarBlockBody = z.infer<typeof createCalendarBlockBodySchema>;

export {
  CANCEL_BEFORE_DAYS_MAX,
  isCalendarDate,
  designerIdSchema,
  designerListQuerySchema,
  designerIdParamSchema,
  calendarBlockIdParamSchema,
  designerCursorSchema,
  createDesignerBodySchema,
  updateDesignerBodySchema,
  updateDesignerStatusBodySchema,
  cancelPolicySchema,
  putWeeklySchedulesBodySchema,
  putScheduleExceptionsBodySchema,
  scheduleExceptionsQuerySchema,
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
  UpdateDesignerStatusBody,
  CancelPolicyValue,
  PutWeeklySchedulesBody,
  PutScheduleExceptionsBody,
  ScheduleExceptionsQuery,
  CreateCalendarBlockBody,
};
