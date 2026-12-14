import { Router } from 'express';
import { requireAuth, requireRole } from '../../middlewares/auth.middleware';
import {
  cancelReservation,
  createReservation,
  designerCancelReservation,
  getMyReservations,
  getReservationById,
  getReservationHistory,
  patchReservationStatus,
  rescheduleReservation,
} from './reservation.controller';

const router = Router();

router.post('/', requireAuth, requireRole('CLIENT'), createReservation);
router.get('/me', requireAuth, requireRole('CLIENT'), getMyReservations);
router.get('/:id/history', requireAuth, getReservationHistory);
router.patch('/:id/status', requireAuth, requireRole('DESIGNER'), patchReservationStatus);
router.post('/:id/cancel', requireAuth, requireRole('CLIENT'), cancelReservation);
router.post(
  '/:id/designer-cancel',
  requireAuth,
  requireRole('DESIGNER'),
  designerCancelReservation,
);
router.patch('/:id', requireAuth, requireRole('CLIENT'), rescheduleReservation);
router.get('/:id', requireAuth, getReservationById);

export default router;
