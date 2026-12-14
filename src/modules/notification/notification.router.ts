import { Router } from 'express';
import { requireAuth, requireRole } from '../../middlewares/auth.middleware';
import {
  broadcastNotification,
  getMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from './notification.controller';

const router = Router();

router.get('/', requireAuth, getMyNotifications);
router.post('/read-all', requireAuth, markAllNotificationsRead);
router.patch('/:id/read', requireAuth, markNotificationRead);

const adminRouter = Router();

adminRouter.post('/broadcast', requireAuth, requireRole('ADMIN'), broadcastNotification);

export default router;
export { adminRouter as adminNotificationRouter };
