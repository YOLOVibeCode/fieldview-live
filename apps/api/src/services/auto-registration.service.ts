/**
 * Auto-Registration Service Implementation
 * 
 * Handles auto-registration of existing viewers to new streams
 * Implements ISP for testability
 */

import type { ViewerIdentity, DirectStreamRegistration } from '@prisma/client';

import { ForbiddenError } from '../lib/errors';
import { isPlaceholderViewerEmail } from '../lib/placeholder-viewer';

import type {
  IAutoRegistrationService,
  IRegistrationChecker,
  IRegistrationCreator,
  IViewerIdentityReader,
  IDirectStreamReader,
} from './auto-registration.interfaces';

export class AutoRegistrationService implements IAutoRegistrationService {
  constructor(
    private registrationChecker: IRegistrationChecker,
    private registrationCreator: IRegistrationCreator,
    private viewerIdentityReader: IViewerIdentityReader,
    private directStreamReader: IDirectStreamReader
  ) {}

  async autoRegister(
    streamSlug: string,
    viewerIdentityId: string
  ): Promise<{
    registration: DirectStreamRegistration & {
      viewerIdentity: ViewerIdentity;
    };
    isNewRegistration: boolean;
  }> {
    // 1. Verify stream exists
    const stream = await this.directStreamReader.getBySlug(streamSlug);
    if (!stream) {
      throw new Error(`Stream not found: ${streamSlug}`);
    }

    // 2. Verify viewer exists
    const viewer = await this.viewerIdentityReader.getById(viewerIdentityId);
    if (!viewer) {
      throw new Error(`Viewer identity not found: ${viewerIdentityId}`);
    }

    // Only someone who signed up with an email is carried to another page. A name-only
    // guest stays a guest (the page asks them again, or for an email), and the coach's
    // own viewer row belongs to the coach's page.
    if (isPlaceholderViewerEmail(viewer.email)) {
      throw new ForbiddenError('Sign up with your email to join this page.');
    }

    // 3. Check if already registered
    const existingRegistration =
      await this.registrationChecker.getExistingRegistration(stream.id, viewerIdentityId);

    if (existingRegistration) {
      // Return existing registration
      return {
        registration: {
          ...existingRegistration,
          viewerIdentity: viewer,
        },
        isNewRegistration: false,
      };
    }

    // 4. Create new registration
    const newRegistration = await this.registrationCreator.createRegistration(
      stream.id,
      viewerIdentityId
    );

    return {
      registration: {
        ...newRegistration,
        viewerIdentity: viewer,
      },
      isNewRegistration: true,
    };
  }
}

