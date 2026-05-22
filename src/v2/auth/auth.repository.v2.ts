import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { UserDocumentV2, UserV2 } from '../users';
import { BaseRepository } from '../common/repositories/base.repository';

/**
 * V2 Auth Repository
 * Contains ONLY authentication-related database operations
 * User management operations are in UsersRepositoryV2
 *
 * Note: ObjectId/Date transformations handled by plugin in schema
 */
@Injectable()
export class AuthRepositoryV2 extends BaseRepository<UserDocumentV2> {
  constructor(@InjectModel(UserV2.name) userModel: Model<UserDocumentV2>) {
    super(userModel);
  }

  // ============================================
  // AUTH-SPECIFIC FIND OPERATIONS
  // ============================================

  /**
   * Find a user by workEmail (for authentication/login)
   * Only searches by workEmail field
   */
  async findByWorkEmail(workEmail: string): Promise<UserDocumentV2 | null> {
    const normalizedWorkEmail = workEmail?.trim()?.toLowerCase();

    if (!normalizedWorkEmail) {
      return null;
    }

    return this.model.findOne({ workEmail: normalizedWorkEmail }).select('+password').exec();
  }

  /**
   * Find user by ID with password field (for password verification)
   */
  async findByIdWithPassword(userId: string): Promise<UserDocumentV2 | null> {
    if (!userId) {
      return null;
    }
    return this.model.findById(userId).select('+password').exec();
  }

  // ============================================
  // AUTH-SPECIFIC UPDATE OPERATIONS
  // ============================================

  /**
   * Update user password
   */
  async updatePassword(userId: string, newPassword: string): Promise<boolean> {
    if (!userId || !newPassword) {
      return false;
    }

    const user = await this.model.findById(userId).select('+password').exec();
    if (!user) {
      return false;
    }

    user.password = newPassword;
    await user.save();
    return true;
  }

  /**
   * Mark first login as complete
   */
  async markFirstLoginComplete(userId: string): Promise<boolean> {
    if (!userId) {
      return false;
    }
    const result = await this.model.findByIdAndUpdate(userId, {
      $set: { isFirstLogin: false },
    });
    return result !== null;
  }
}
