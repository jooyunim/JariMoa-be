import { z } from 'zod';
import { AppError } from '../../lib/error';
import { isCalendarDate } from '../designer/designer.schema';

const reservationIdSchema = z.coerce
  .number()
  .int({ error: '유효하지 않은 id입니다.' })
  .positive({ error: '유효하지 않은 id입니다.' });

const designerIdSchema = z.coerce
  .number()
  .int({ error: '유효하지 않은 id입니다.' })
  .positive({ error: '유효하지 않은 id입니다.' });

const reservationIdParamSchema = z.object({
  id: reservationIdSchema,
});

const designerIdParamSchema = z.object({
  id: designerIdSchema,
});

const availableTimesQuerySchema = z.object({
  date: z
    .string({ error: 'date가 필요합니다.' })
    .regex(/^\d{4}-\d{2}-\d{2}$/, { error: 'date는 YYYY-MM-DD 형식이어야 합니다.' })
    .refine(isCalendarDate, { error: '존재하지 않는 날짜입니다.' }),
  serviceId: z.coerce
    .number()
    .int({ error: 'serviceId가 필요합니다.' })
    .positive({ error: 'serviceId가 필요합니다.' }),
});

const createReservationBodySchema = z.object({
  designerId: z.coerce
    .number()
    .int({ error: 'designerId가 필요합니다.' })
    .positive({ error: 'designerId가 필요합니다.' }),
  serviceId: z.coerce
    .number()
    .int({ error: 'serviceId가 필요합니다.' })
    .positive({ error: 'serviceId가 필요합니다.' }),
  startAt: z.iso.datetime({ error: 'startAt은 ISO datetime이어야 합니다.' }),
  requestMessage: z.string().max(1000).optional(),
});

const rescheduleReservationBodySchema = z.object({
  startAt: z.iso.datetime({ error: 'startAt은 ISO datetime이어야 합니다.' }),
});

const patchReservationStatusBodySchema = z.object({
  status: z.enum(['COMPLETED', 'NO_SHOW']),
  reason: z.string().max(500).optional(),
});

const designerCancelBodySchema = z.object({
  reason: z.string().max(500).optional(),
});

const parseWithZod = <T>(schema: z.ZodType<T>, data: unknown): T => {
  const result = schema.safeParse(data);
  if (!result.success) {
    const message = result.error.issues[0]?.message ?? '유효하지 않은 요청입니다.';
    throw new AppError(message, 400, 'VALIDATION_FAILED');
  }
  return result.data;
};

type ReservationIdParam = z.infer<typeof reservationIdParamSchema>;
type DesignerIdParam = z.infer<typeof designerIdParamSchema>;
type CreateReservationBody = z.infer<typeof createReservationBodySchema>;
type RescheduleReservationBody = z.infer<typeof rescheduleReservationBodySchema>;
type PatchReservationStatusBody = z.infer<typeof patchReservationStatusBodySchema>;
type DesignerCancelBody = z.infer<typeof designerCancelBodySchema>;
type AvailableTimesQuery = z.infer<typeof availableTimesQuerySchema>;

export {
  reservationIdParamSchema,
  designerIdParamSchema,
  createReservationBodySchema,
  rescheduleReservationBodySchema,
  patchReservationStatusBodySchema,
  designerCancelBodySchema,
  availableTimesQuerySchema,
  parseWithZod,
};
export type {
  ReservationIdParam,
  DesignerIdParam,
  CreateReservationBody,
  RescheduleReservationBody,
  PatchReservationStatusBody,
  DesignerCancelBody,
  AvailableTimesQuery,
};
