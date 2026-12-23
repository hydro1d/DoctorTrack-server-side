import { Router } from 'express';
import {
  listAdminUsers,
  updateUserBlockStatus,
  updateUserRole,
} from '../controllers/admin.controller';
import { authenticate, authorize } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import {
  adminUserIdParamSchema,
  listAdminUsersQuerySchema,
  updateUserBlockBodySchema,
  updateUserRoleBodySchema,
} from '../schemas/admin.schema';

const router = Router();

router.use(authenticate, authorize('admin'));

router.get('/users', validate({ query: listAdminUsersQuerySchema }), listAdminUsers);
router.patch(
  '/users/:id/role',
  validate({ params: adminUserIdParamSchema, body: updateUserRoleBodySchema }),
  updateUserRole
);
router.patch(
  '/users/:id/block',
  validate({ params: adminUserIdParamSchema, body: updateUserBlockBodySchema }),
  updateUserBlockStatus
);

export default router;
