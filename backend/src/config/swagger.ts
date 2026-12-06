import path from 'path';
import swaggerJsdoc from 'swagger-jsdoc';

const swaggerOptions: swaggerJsdoc.Options = {
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'Pairly Backend API',
      version: '0.1.0',
      description: 'REST API foundation for Pairly, a Telegram-based Marriage Compatibility Assessment Bot.',
    },
    servers: [
      {
        url: '/',
        description: 'Current server',
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },
  },
  apis: [
    path.resolve(__dirname, '../app.ts').replace(/\\/g, '/'),
    path.resolve(__dirname, '../app.js').replace(/\\/g, '/'),
    path.resolve(__dirname, '../modules/**/*.routes.ts').replace(/\\/g, '/'),
    path.resolve(__dirname, '../modules/**/*.routes.js').replace(/\\/g, '/'),
  ],
};

export const swaggerSpec = swaggerJsdoc(swaggerOptions);
