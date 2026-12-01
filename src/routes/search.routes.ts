import { Router } from 'express';
import { globalSearch } from '../controllers/search.controller';
import { authenticate } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import { globalSearchQuerySchema } from '../schemas/search.schema';

const router = Router();

router.use(authenticate);

router.get('/', validate({ query: globalSearchQuerySchema }), globalSearch);

export default router;
