/**
 * Express API Server
 * 
 * Main server setup with middleware and routes.
 */

import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import cron from 'node-cron';

import { logger } from './lib/logger';
import { installProcessSafetyNet } from './lib/process-safety-net';
import { initSentry } from './lib/sentry';
import { errorHandler } from './middleware/errorHandler';
import { sendStreamReminders } from './jobs/send-stream-reminders';
import { autoPurgeDeletedStreams } from './jobs/auto-purge-streams';
import { checkAndPollCameraSources } from './jobs/camera-source-poll';
import { createAdminRouter } from './routes/admin';
import { createAdminAnnouncementsRouter, createPublicAnnouncementsRouter } from './routes/admin.announcements';
import { createAdminConfigRouter, createPublicPlatformFeeRouter } from './routes/admin.config';
import { createAdminCouponsRouter } from './routes/admin.coupons';
import { createAdminPlatformRouter } from './routes/admin.platform';
import { createAdminSetupRouter } from './routes/admin.setup';
import { createMagicLinkRouter } from './routes/auth.magic-link';
import { createPasswordResetRouter } from './routes/auth.password-reset';
import { createHealthRouter } from './routes/health';
import { createOwnersRouter } from './routes/owners';
import { createOwnersAnalyticsRouter } from './routes/owners.analytics';
import { createOwnersGamesRouter } from './routes/owners.games';
import { createOwnersMeRouter } from './routes/owners.me';
import { createOwnersStreamsRouter } from './routes/owners.streams';
import { createOwnersTextCommandsRouter } from './routes/owners.text-commands';
import { createOwnersWatchLinksRouter } from './routes/owners.watch-links';
import { createOwnersEventsRouter } from './routes/owners.events';
import { createOwnersMembersRouter } from './routes/owners.members';
import { createOwnersDirectStreamsRouter } from './routes/owners.direct-streams';
import { createOwnersDirectStreamEventsRouter } from './routes/owners.direct-stream-events';
import { createOwnersLedgerRouter } from './routes/owners.ledger';
import { createOwnersPaymentsRouter } from './routes/owners.payments';
import { createOwnersTeamRouter } from './routes/owners.team';
import { createOwnersSeasonPassRouter } from './routes/owners.season-pass';
import { createOwnersCameraSourcesRouter } from './routes/owners.camera-sources';
import { createPublicRouter } from './routes/public.checkout';
import { createPublicSmsOptInRouter } from './routes/public.sms-opt-in';
import { createPublicSubscriptionsRouter } from './routes/public.subscriptions';
import { createPublicGamesRouter } from './routes/public.games';
import { createPublicPurchasesRouter } from './routes/public.purchases';
import { createWatchRouter } from './routes/public.watch';
import { createPublicWatchLinksRouter } from './routes/public.watch-links';
import { createRobotsRouter } from './routes/robots';
import { createStreamLinksRouter } from './routes/stream-links';
import { createDirectRouter } from './routes/direct';
import { createDirectLifecycleRouter } from './routes/direct-lifecycle';
import { createDirectLiveStreamsRouter } from './routes/direct.live-streams';
import { createDirectViewerRouter } from './routes/public.direct-viewer';
import { rewriteHierarchicalDirectPath } from './lib/direct-slug';
import { createPublicDirectRegistrationRouter } from './routes/public.direct-registration';
import { createPublicDirectNotifyMeRouter } from './routes/public.direct-notify-me';
import { createPublicViewerAccountRouter } from './routes/public.viewer-account';
import { createAdminDirectStreamsRouter } from './routes/admin.direct-streams';
import { createAdminDirectStreamEventsRouter } from './routes/admin.direct-stream-events';
import { createAdminSeedRouter } from './routes/admin.seed';
import { createPublicGameViewerRouter } from './routes/public.game-viewer';
import { createPublicGameChatRouter } from './routes/public.game-chat';
import { createPublicCouponsRouter } from './routes/public.coupons';
import { createPublicDirectStreamEventsRouter } from './routes/public.direct-stream-events';
import { createEarlyAccessRouter } from './routes/early-access';
import scoreboardRouter from './routes/scoreboard';
import gameEventsRouter from './routes/game-events';
import { createTestCleanupRouter } from './routes/test.cleanup';
import { createTestStreamsRouter } from './routes/test.streams';
import { createMarketplaceWebhookRouter } from './routes/webhooks.marketplace';
import { createTwilioWebhookRouter } from './routes/webhooks.twilio';
import clipsRouter from './routes/clips.routes';
import bookmarksRouter from './routes/bookmarks.routes';
import recordingsRouter from './routes/recordings.routes';

// Initialize Sentry error tracking (optional, requires SENTRY_DSN env var)
initSentry();

const app: Express = express();
const PORT = process.env.PORT || 4301;

// Trust proxy (Railway/NGINX) so req.protocol/host are correct for webhooks
app.set('trust proxy', 1);

// Security headers
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'https:'],
        connectSrc: [
          "'self'",
          'https://mux.com',
          'https://*.mux.com',
        ],
        frameSrc: ["'self'"],
      },
    },
  })
);

// CORS configuration
const corsOrigins = process.env.CORS_ORIGIN?.split(',') || ['http://localhost:4300'];
app.use(
  cors({
    origin: corsOrigins,
    credentials: true,
    optionsSuccessStatus: 200,
  })
);

// Twilio SMS webhooks: mount before express.json() so inbound urlencoded raw bytes are captured first.
app.use('/api/webhooks', createTwilioWebhookRouter());

// Middleware
app.use(express.json({
  verify: (req, _res, buf) => {
    // Preserve raw body for webhook signature verification (Square requires exact bytes)
    (req as unknown as { rawBody?: Buffer }).rawBody = buf;
  },
}));
app.use(pinoHttp({ logger }));

// Routes
app.use('/', createRobotsRouter()); // robots.txt: first, before any auth or rate limit
app.use('/', createHealthRouter());
app.use('/api/admin', createAdminRouter());
app.use('/api/admin/config', createAdminConfigRouter());
app.use('/api/admin/announcements', createAdminAnnouncementsRouter());
app.use('/api/admin/coupons', createAdminCouponsRouter());
app.use('/api/admin/platform', createAdminPlatformRouter());
app.use('/api/admin/setup', createAdminSetupRouter());
app.use('/api/admin/direct-streams', createAdminDirectStreamsRouter());
app.use('/api/admin/direct-streams', createAdminDirectStreamEventsRouter());
app.use('/api/admin/seed', createAdminSeedRouter());
app.use('/api/auth/password-reset', createPasswordResetRouter());
app.use('/api/auth/magic-link', createMagicLinkRouter());
app.use('/api/owners', createOwnersRouter());
app.use('/api/owners', createOwnersAnalyticsRouter());
app.use('/api/owners', createOwnersGamesRouter());
app.use('/api/owners', createOwnersMeRouter());
app.use('/api/owners', createOwnersStreamsRouter());
app.use('/api/owners', createOwnersWatchLinksRouter());
app.use('/api/owners', createOwnersEventsRouter());
app.use('/api/owners', createOwnersMembersRouter());
app.use('/api/owners', createOwnersDirectStreamsRouter());
app.use('/api/owners', createOwnersDirectStreamEventsRouter());
app.use('/api/owners', createOwnersCameraSourcesRouter());
app.use('/api/owners', createOwnersTextCommandsRouter());
app.use('/api/owners', createOwnersLedgerRouter());
app.use('/api/owners', createOwnersPaymentsRouter());
app.use('/api/owners', createOwnersTeamRouter());
app.use('/api/owners', createOwnersSeasonPassRouter());
app.use('/api/public', createPublicPlatformFeeRouter());
app.use('/api/public', createPublicAnnouncementsRouter());
app.use('/api/public', createPublicRouter());
app.use('/api/public', createPublicSubscriptionsRouter());
app.use('/api/public', createPublicSmsOptInRouter());
app.use('/api/public', createPublicGamesRouter());
app.use('/api/public', createPublicPurchasesRouter());
app.use('/api/public', createPublicWatchLinksRouter());
app.use('/api/public', createWatchRouter());
app.use('/api/public', createDirectViewerRouter());
app.use('/api/public/direct', createPublicDirectRegistrationRouter());
app.use('/api/public/direct', createPublicDirectNotifyMeRouter());
app.use('/api/public/viewer', createPublicViewerAccountRouter());
app.use('/api/public', createPublicGameViewerRouter());
app.use('/api/public', createPublicGameChatRouter());
app.use('/api/public/direct', createPublicDirectStreamEventsRouter());
app.use('/api/public/coupons', createPublicCouponsRouter());
app.use('/api/early-access', createEarlyAccessRouter());
// Note: Subscription routes are mounted at /api/public, so routes defined as '/subscriptions' become /api/public/subscriptions
app.use('/api/streams', createStreamLinksRouter());
app.use('/api/direct', rewriteHierarchicalDirectPath);
app.use('/api/direct', createDirectRouter());
app.use('/api/direct', createDirectLifecycleRouter());
app.use('/api/direct', createDirectLiveStreamsRouter());
app.use('/api/direct', scoreboardRouter);
app.use('/api/direct', gameEventsRouter);
app.use('/api/clips', clipsRouter);
app.use('/api/bookmarks', bookmarksRouter);
app.use('/api/recordings', recordingsRouter);
app.use('/api/webhooks', createMarketplaceWebhookRouter());

// Test routes (POC/development only)
const enableTestRoutes = process.env.ENABLE_TEST_ROUTES === '1' || process.env.NODE_ENV !== 'production';
if (enableTestRoutes) {
  app.use('/api/test/streams', createTestStreamsRouter());
  app.use('/api/test/cleanup', createTestCleanupRouter());
}

// Error handling (must be last)
app.use(errorHandler);

// Initialize cron jobs
// Run stream reminder job every minute
cron.schedule('* * * * *', async () => {
  try {
    await sendStreamReminders();
  } catch (error) {
    logger.error({ error }, 'Stream reminder cron job failed');
  }
});

// Run auto-purge job daily at 3 AM
cron.schedule('0 3 * * *', async () => {
  try {
    await autoPurgeDeletedStreams();
  } catch (error) {
    logger.error({ error }, 'Auto-purge cron job failed');
  }
});

// Camera source polling: match live camera streams to upcoming events (every minute)
cron.schedule('* * * * *', async () => {
  try {
    await checkAndPollCameraSources();
  } catch (error) {
    logger.error({ error }, 'Camera source poll cron job failed');
  }
});

logger.info(
  'Cron jobs initialized: stream reminders (every minute), auto-purge (daily at 3 AM), camera source poll (every minute)'
);

// Initialize cleanup jobs (DVR video cleanup)
import { initializeCleanupJobs } from './jobs/cleanup';
initializeCleanupJobs();

// Start server
if (require.main === module) {
  // Only the real process: tests import `app` and must keep their runner's own handling.
  installProcessSafetyNet(process, logger);
  app.listen(PORT, () => {
    logger.info({ port: PORT }, 'API server started');
  });
}

export default app;
export { app };
