import { Router } from 'express';
import { requireAuth, requireRole } from '../../middlewares/auth.middleware';
import {
  acceptAdminInvite,
  createAdminInvite,
  login,
  logout,
  me,
  refresh,
  signup,
} from './auth.controller';

const router = Router();

router.post('/signup', signup);
router.post('/login', login);
router.post('/logout', requireAuth, logout);
router.post('/refresh', refresh);
router.get('/me', requireAuth, me);
router.post('/admin/invites', requireAuth, requireRole('ADMIN'), createAdminInvite);
router.post('/admin/invites/accept', acceptAdminInvite);

export default router;
