import express, { type Express, type Request, type Response } from 'express';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { swaggerSpec } from './config/swagger';
import { errorHandler } from './middleware/errorHandler';
import { notFoundHandler } from './middleware/notFound';
import { requestLogger } from './middleware/requestLogger';

/**
 * Creates and configures the Express application without starting the HTTP server.
 */
export function createApp(): Express {
  const app = express();

  app.use(express.json());
  app.use(requestLogger);

  app.get('/api/docs.json', (_req: Request, res: Response) => {
    res.status(200).json(swaggerSpec);
  });

  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

  /**
   * @openapi
   * /api/health:
   *   get:
   *     summary: Health check endpoint
   *     description: Confirms that the Pairly backend service is running.
   *     tags:
   *       - System
   *     responses:
   *       200:
   *         description: Backend is running
   *         content:
   *           application/json:
   *             schema:
   *               type: object
   *               properties:
   *                 status:
   *                   type: string
   *                   example: ok
   *                 service:
   *                   type: string
   *                   example: pairly-backend
   *                 environment:
   *                   type: string
   *                   example: development
   *                 timestamp:
   *                   type: string
   *                   format: date-time
   */
  app.get('/api/health', (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'ok',
      service: 'pairly-backend',
      environment: env.NODE_ENV,
      timestamp: new Date().toISOString(),
    });
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export const app = createApp();
