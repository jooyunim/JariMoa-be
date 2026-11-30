import prisma from '../../lib/prisma';
import { designerCursorSchema, parseWithZod, type DesignerCursor } from './designer.schema';

const encodeCursor = (payload: DesignerCursor) =>
  Buffer.from(JSON.stringify(payload)).toString('base64');

const decodeCursor = (cursor: string): DesignerCursor => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(cursor, 'base64').toString('utf8'));
  } catch {
    parsed = null;
  }
  return parseWithZod(designerCursorSchema, parsed);
};

const findDesignerList = async (limit: number, cursor?: string) => {
  const take = limit + 1;
  const decoded = cursor ? decodeCursor(cursor) : null;

  const designers = await prisma.designer.findMany({
    take,
    ...(decoded && { cursor: { id: BigInt(decoded.id) }, skip: 1 }),
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    where: { deletedAt: null },
  });

  const hasNext = designers.length > limit;
  const data = hasNext ? designers.slice(0, limit) : designers;
  const last = data[data.length - 1];
  const nextCursor = hasNext
    ? encodeCursor({ id: String(last.id), createdAt: last.createdAt.toISOString() })
    : null;

  return { data, nextCursor };
};

const findDesignerById = async (id: number) =>
  prisma.designer.findUnique({
    where: { id: BigInt(id) },
  });

export { findDesignerList, findDesignerById, encodeCursor, decodeCursor };
