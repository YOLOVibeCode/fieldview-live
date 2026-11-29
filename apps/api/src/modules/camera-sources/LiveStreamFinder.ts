/**
 * LiveStreamFinder — "what is live right now for this owner?" across every camera
 * source they have connected. The single path used by both the admin search
 * button and the scheduled sync, so no provider logic is repeated.
 */

import { BadRequestError } from '../../lib/errors';
import { logger } from '../../lib/logger';
import type {
  CameraSourceRecord,
  ICameraSourceReader,
  ICameraSourceWriter,
} from '../../repositories/ICameraSourceRepository';

import {
  ConnectionExpiredError,
  type ICameraProvider,
  type ICameraProviderRegistry,
  type ILiveStreamFinder,
  type LiveStream,
  type OwnerLiveStreams,
  type SourceHealth,
  type SourceReport,
} from './interfaces';
import { openSecrets, sealSecrets, secretsNeedReseal, type SecretScope } from './secrets';

/** Opens and seals a source's secrets (injectable for tests). */
export interface ISecretsVault {
  open(sealed: unknown, scope: SecretScope): Record<string, string>;
  seal(secrets: Record<string, string>, scope: SecretScope): Record<string, string>;
  needsReseal(sealed: unknown): boolean;
}

const defaultVault: ISecretsVault = { open: openSecrets, seal: sealSecrets, needsReseal: secretsNeedReseal };

export interface LiveStreamFinderDeps {
  sourceReader: ICameraSourceReader;
  sourceWriter: Pick<ICameraSourceWriter, 'setStatus' | 'updateSecrets'>;
  registry: ICameraProviderRegistry;
  vault?: ISecretsVault;
}

interface SourceOutcome {
  report: SourceReport;
  streams: LiveStream[];
}

export class LiveStreamFinder implements ILiveStreamFinder {
  private readonly sourceReader: ICameraSourceReader;
  private readonly sourceWriter: Pick<ICameraSourceWriter, 'setStatus' | 'updateSecrets'>;
  private readonly registry: ICameraProviderRegistry;
  private readonly vault: ISecretsVault;

  constructor(deps: LiveStreamFinderDeps) {
    this.sourceReader = deps.sourceReader;
    this.sourceWriter = deps.sourceWriter;
    this.registry = deps.registry;
    this.vault = deps.vault ?? defaultVault;
  }

  async findForOwner(ownerAccountId: string): Promise<OwnerLiveStreams> {
    const sources = await this.sourceReader.listByOwner(ownerAccountId);
    // One source failing must not hide another's streams.
    const outcomes = await Promise.all(sources.map((source) => this.findForSource(source)));
    return {
      streams: outcomes.flatMap((o) => o.streams),
      sources: outcomes.map((o) => o.report),
    };
  }

  private async findForSource(source: CameraSourceRecord): Promise<SourceOutcome> {
    let displayName = source.provider;
    const outcome = (status: SourceHealth, streams: LiveStream[] = []): SourceOutcome => ({
      report: { provider: source.provider, displayName, status },
      streams,
    });

    try {
      const provider = this.registry.get(source.provider);
      displayName = provider.displayName;
      if (source.status === 'needs_reconnect') return outcome('needs_reconnect');

      const scope: SecretScope = { ownerAccountId: source.ownerAccountId, provider: source.provider };
      const secrets = this.vault.open(source.secrets, scope);
      await this.resealIfStale(source, secrets, scope);

      try {
        const streams = await provider.lister.listLive({
          id: source.id,
          ownerAccountId: source.ownerAccountId,
          provider: source.provider,
          config: source.config,
          secrets,
        });
        return outcome('ok', streams);
      } catch (err) {
        if (err instanceof ConnectionExpiredError) {
          return this.refreshExpiredSession(source, provider, secrets, scope, outcome);
        } else {
          throw err;
        }
      }
    } catch (err) {
      logger.error({ err, cameraSourceId: source.id, provider: source.provider }, 'Camera source lookup failed');
      return outcome('error');
    }
  }

  /**
   * Sign in once with the stored password. A refused password is deleted and
   * never retried. No password means the coach must reconnect.
   */
  private async refreshExpiredSession(
    source: CameraSourceRecord,
    provider: ICameraProvider,
    secrets: Record<string, string>,
    scope: SecretScope,
    outcome: (status: SourceHealth, streams?: LiveStream[]) => SourceOutcome
  ): Promise<SourceOutcome> {
    const password = secrets.password;
    if (!password) {
      await this.markNeedsReconnect(source.id, source.provider);
      return outcome('needs_reconnect');
    }

    try {
      const email = typeof source.config.email === 'string' ? source.config.email : '';
      const clubUrl = typeof source.config.clubUrl === 'string' ? source.config.clubUrl : '';
      const refreshed = await provider.connector.connect({ email, clubUrl, password });
      const nextSecrets = { ...refreshed.secrets, password };
      await this.sourceWriter.updateSecrets(source.id, this.vault.seal(nextSecrets, scope));
      const streams = await provider.lister.listLive({
        id: source.id,
        ownerAccountId: source.ownerAccountId,
        provider: source.provider,
        config: source.config,
        secrets: nextSecrets,
      });
      return outcome('ok', streams);
    } catch (err) {
      if (err instanceof BadRequestError || err instanceof ConnectionExpiredError) {
        const rest = { ...secrets };
        delete rest.password;
        await this.sourceWriter.updateSecrets(source.id, this.vault.seal(rest, scope)).catch((writeErr) => {
          logger.error({ err: writeErr, cameraSourceId: source.id }, 'Could not drop refused camera password');
        });
        await this.markNeedsReconnect(source.id, source.provider);
        return outcome('needs_reconnect');
      }
      throw err;
    }
  }

  private async markNeedsReconnect(cameraSourceId: string, provider: string): Promise<void> {
    await this.sourceWriter.setStatus(cameraSourceId, 'needs_reconnect').catch((writeErr) => {
      logger.error({ err: writeErr, cameraSourceId }, 'Could not mark camera source needs_reconnect');
    });
    logger.warn({ cameraSourceId, provider }, 'Camera source needs reconnecting');
  }

  /** Upgrade secrets stored in an older format or under a rotated key. Best effort: never blocks a lookup. */
  private async resealIfStale(
    source: CameraSourceRecord,
    secrets: Record<string, string>,
    scope: SecretScope
  ): Promise<void> {
    if (!this.vault.needsReseal(source.secrets)) return;
    try {
      await this.sourceWriter.updateSecrets(source.id, this.vault.seal(secrets, scope));
      logger.info({ cameraSourceId: source.id }, 'Camera source secrets re-sealed');
    } catch (err) {
      logger.error({ err, cameraSourceId: source.id }, 'Could not re-seal camera source secrets');
    }
  }
}
