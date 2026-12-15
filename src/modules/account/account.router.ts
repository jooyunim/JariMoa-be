import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth.middleware';
import { updateMe, withdraw } from './account.controller';

const router = Router();

router.patch('/me', requireAuth, updateMe);
router.post('/withdraw', requireAuth, withdraw);

export default router;
