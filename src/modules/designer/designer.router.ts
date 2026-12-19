import { Router } from 'express';
import { requireAuth, requireRole } from '../../middlewares/auth.middleware';
import {
  getDesignerList,
  getDesignerById,
  getWeeklySchedules,
  getScheduleExceptions,
  createDesigner,
  updateDesigner,
  getMyDesigner,
  updateDesignerStatus,
  deleteDesigner,
  putWeeklySchedules,
  putScheduleExceptions,
  postCalendarBlock,
  removeCalendarBlock,
} from './designer.controller';
import { getAvailableTimes, getDesignerReservations } from '../reservation/reservation.controller';
import { createServiceForDesigner, listServicesByDesigner } from '../service/service.controller';

const router = Router();

router.get('/', getDesignerList);
// `/:id`보다 먼저 등록해야 `me`가 id로 해석되지 않는다.
router.get('/me', requireAuth, requireRole('DESIGNER'), getMyDesigner);
router.get('/:id', getDesignerById);
router.post('/', requireAuth, requireRole('DESIGNER'), createDesigner);
router.patch('/:id', requireAuth, requireRole('DESIGNER', 'ADMIN'), updateDesigner);
router.patch('/:id/status', requireAuth, requireRole('DESIGNER'), updateDesignerStatus);
router.delete('/:id', requireAuth, requireRole('DESIGNER', 'ADMIN'), deleteDesigner);

router.get('/:id/services', listServicesByDesigner);
router.post('/:id/services', requireAuth, requireRole('DESIGNER'), createServiceForDesigner);
router.get('/:id/reservations', requireAuth, requireRole('DESIGNER'), getDesignerReservations);

router.get('/:id/weekly-schedules', getWeeklySchedules);
router.get('/:id/schedule-exceptions', getScheduleExceptions);
router.get('/:id/available-times', getAvailableTimes);
router.put('/:id/weekly-schedules', requireAuth, requireRole('DESIGNER'), putWeeklySchedules);
router.put('/:id/schedule-exceptions', requireAuth, requireRole('DESIGNER'), putScheduleExceptions);
router.post('/:id/calendar-blocks', requireAuth, requireRole('DESIGNER'), postCalendarBlock);
router.delete(
  '/:id/calendar-blocks/:blockId',
  requireAuth,
  requireRole('DESIGNER'),
  removeCalendarBlock,
);

export default router;
