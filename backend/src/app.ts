import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import multer from 'multer';
import { UPLOAD_DIR } from './middleware/upload';

import authRoutes from './modules/auth/routes';
import licensingRoutes from './modules/licensing/routes';
import operatorRoutes from './modules/operators/routes';
import monitoringRoutes from './modules/monitoring/routes';
import playerProtectionRoutes from './modules/playerProtection/routes';
import enforcementRoutes from './modules/enforcement/routes';
import publicPortalRoutes from './modules/publicPortal/routes';
import dashboardRoutes from './modules/dashboard/routes';
import financialIntelRoutes from './modules/financialIntel/routes';
import adminRoutes from './modules/admin/routes';

export function buildApp() {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: process.env.ALLOWED_ORIGINS?.split(',') || '*' }));
  app.use(express.json({ limit: '5mb' }));
  app.use(rateLimit({ windowMs: 60 * 1000, max: 300 }));

  app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'ggc-platform-backend' }));

  // Serve citizen-submitted evidence files. See middleware/upload.ts for
  // the honest caveat on ephemeral storage in containerized deployments.
  app.use('/uploads', express.static(UPLOAD_DIR));

  app.use('/api/auth', authRoutes);
  app.use('/api/licensing', licensingRoutes);
  app.use('/api/operators', operatorRoutes);
  app.use('/api/monitoring', monitoringRoutes);
  app.use('/api/player-protection', playerProtectionRoutes);
  app.use('/api/enforcement', enforcementRoutes);
  app.use('/public', publicPortalRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/financial-intel', financialIntelRoutes);
  app.use('/api/admin', adminRoutes);

  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    // File upload validation errors (bad type, too large, too many files)
    // are client input problems, not server faults, so they get a 400,
    // not the generic 500 below. multer.MulterError covers size/count
    // limits; the fileFilter in middleware/upload.ts throws a plain Error
    // for unsupported mime types, matched here by its message prefix.
    if (err instanceof multer.MulterError || err.message?.startsWith('Unsupported file type')) {
      return res.status(400).json({ error: err.message });
    }
    console.error(err);
    res.status(err.status || 500).json({ error: process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message });
  });

  return app;
}
