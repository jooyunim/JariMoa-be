import { z } from 'zod';
import { AppError } from '../../lib/error';

const parseWithZod = <T>(schema: z.ZodType<T>, data: unknown): T => {
  const result = schema.safeParse(data);
  if (!result.success) {
    const message = result.error.issues[0]?.message ?? '유효하지 않은 요청입니다.';
    throw new AppError(message, 400, 'VALIDATION_FAILED');
  }
  return result.data;
};

const phoneSchema = z
  .string()
  .min(1, { error: '휴대전화를 입력해 주세요.' })
  .regex(/^(?=.*[0-9])[0-9+\- ]{8,20}$/, { error: '휴대전화 형식이 올바르지 않습니다.' });

const updateMeBodySchema = z
  .object({
    name: z.string().min(1, { error: '이름을 입력해 주세요.' }).optional(),
    nickname: z
      .union([z.string().min(1, { error: '닉네임을 입력해 주세요.' }), z.null()])
      .optional(),
    description: z.union([z.string(), z.null()]).optional(),
    phoneNumber: phoneSchema.optional(),
  })
  .refine(
    (body) =>
      body.name !== undefined ||
      body.nickname !== undefined ||
      body.description !== undefined ||
      body.phoneNumber !== undefined,
    { error: '수정할 필드가 필요합니다.' },
  );

type UpdateMeBody = z.infer<typeof updateMeBodySchema>;

export { parseWithZod, updateMeBodySchema };
export type { UpdateMeBody };
