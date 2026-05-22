import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { BaseRepository } from '../common/repositories/base.repository';
import { ReferralDocumentV2, ReferralV2 } from './schemas/referral.schema.v2';

@Injectable()
export class ReferralRepositoryV2 extends BaseRepository<ReferralDocumentV2> {
  constructor(
    @InjectModel(ReferralV2.name)
    referralModel: Model<ReferralDocumentV2>,
  ) {
    super(referralModel);
  }

  /** Create a referral record (externalId from external system + userId) */
  async createReferral(
    externalId: string,
    userId: string | Types.ObjectId,
  ): Promise<ReferralDocumentV2> {
    const uid = typeof userId === 'string' ? new Types.ObjectId(userId) : userId;
    const doc = await this.model.create({
      externalId,
      userId: uid,
    });
    return doc as ReferralDocumentV2;
  }

  /** Find all external IDs for a user (for status tracking) */
  async findIdsByUserId(userId: string | Types.ObjectId): Promise<string[]> {
    const uid = typeof userId === 'string' ? new Types.ObjectId(userId) : userId;
    const docs = await this.model.find({ userId: uid }).lean().exec();
    return (docs as { externalId: string }[]).map((d) => d.externalId);
  }
}
