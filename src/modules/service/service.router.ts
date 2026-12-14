import { Router } from 'express';
import { requireAuth, requireRole } from '../../middlewares/auth.middleware';
import { removeService, updateService } from './service.controller';

const router = Router();

router.patch('/:id', requireAuth, requireRole('DESIGNER'), updateService);
router.delete('/:id', requireAuth, requireRole('DESIGNER'), removeService);

export default router;
