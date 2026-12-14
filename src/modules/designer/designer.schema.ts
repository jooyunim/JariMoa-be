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
const updateDesignerBodySchema = designerProfileBodySchema;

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
type DesignerCursor = z.infer<typeof designerCursorSchema>;
type CreateDesignerBody = z.infer<typeof createDesignerBodySchema>;
type UpdateDesignerBody = z.infer<typeof updateDesignerBodySchema>;

export {
  designerIdSchema,
  designerListQuerySchema,
  designerIdParamSchema,
  designerCursorSchema,
  createDesignerBodySchema,
  updateDesignerBodySchema,
  parseWithZod,
};
export type {
  DesignerListQuery,
  DesignerIdParam,
  DesignerCursor,
  CreateDesignerBody,
  UpdateDesignerBody,
};
