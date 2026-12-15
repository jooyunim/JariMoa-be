import { z } from 'zod';
import { AppError } from '../../lib/error';

/** 시술 가격 업무 상한 (원) */
const PRICE_MAX = 1_000_000;
/** 시술 시간 업무 상한 (분) — 3시간 */
const DURATION_MINUTES_MAX = 180;

const idSchema = z.coerce
  .number()
  .int({ error: '유효하지 않은 id입니다.' })
  .positive({ error: '유효하지 않은 id입니다.' });

const designerIdParamSchema = z.object({
  id: idSchema,
});

const serviceIdParamSchema = z.object({
  id: idSchema,
});

const durationMinutesSchema = z
  .number({ error: '시술 시간은 숫자여야 합니다.' })
  .int({ error: '시술 시간은 정수(분)여야 합니다.' })
  .positive({ error: '시술 시간은 1분 이상이어야 합니다.' })
  .max(DURATION_MINUTES_MAX, { error: '시술 시간은 3시간(180분) 이하여야 합니다.' })
  .refine((v) => v % 30 === 0, {
    error: '시술 시간은 30분 배수여야 합니다.',
  });

const priceSchema = z
  .number({ error: 'price는 숫자여야 합니다.' })
  .int({ error: 'price는 정수여야 합니다.' })
  .nonnegative({ error: 'price는 0 이상이어야 합니다.' })
  .max(PRICE_MAX, { error: 'price는 100만원 이하여야 합니다.' });

const createServiceBodySchema = z.object({
  name: z
    .string({ error: 'name이 필요합니다.' })
    .min(1, { error: 'name이 필요합니다.' })
    .max(100, { error: 'name은 100자 이하여야 합니다.' }),
  price: priceSchema,
  durationMinutes: durationMinutesSchema,
});

const updateServiceBodySchema = z
  .object({
    name: z
      .string()
      .min(1, { error: 'name이 필요합니다.' })
      .max(100, { error: 'name은 100자 이하여야 합니다.' })
      .optional(),
    price: priceSchema.optional(),
    durationMinutes: durationMinutesSchema.optional(),
  })
  .refine(
    (body) =>
      body.name !== undefined || body.price !== undefined || body.durationMinutes !== undefined,
    {
      error: '수정할 필드가 필요합니다.',
    },
  );

const parseWithZod = <T>(schema: z.ZodType<T>, data: unknown): T => {
  const result = schema.safeParse(data);
  if (!result.success) {
    const message = result.error.issues[0]?.message ?? '유효하지 않은 요청입니다.';
    throw new AppError(message, 400, 'VALIDATION_FAILED');
  }
  return result.data;
};

type DesignerIdParam = z.infer<typeof designerIdParamSchema>;
type ServiceIdParam = z.infer<typeof serviceIdParamSchema>;
type CreateServiceBody = z.infer<typeof createServiceBodySchema>;
type UpdateServiceBody = z.infer<typeof updateServiceBodySchema>;

export {
  designerIdParamSchema,
  serviceIdParamSchema,
  createServiceBodySchema,
  updateServiceBodySchema,
  parseWithZod,
};
export type { DesignerIdParam, ServiceIdParam, CreateServiceBody, UpdateServiceBody };
