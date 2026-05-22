import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import {
  FeatureFlag,
  FeatureFlagDocument,
} from "../kpi/schemas/feature-flag.schema";

@Injectable()
export class FeatureFlagsCommand {
  constructor(
    @InjectModel(FeatureFlag.name)
    private readonly featureFlagModel: Model<FeatureFlagDocument>,
  ) {}

  async addFeatureFlag(
    key: string,
    name: string,
    enabled: boolean = false,
    description?: string,
  ): Promise<void> {
    try {
      const existingFlag = await this.featureFlagModel.findOne({ key }).exec();

      if (existingFlag) {
        // Update name if it's missing or different
        if (!existingFlag.name || existingFlag.name !== name) {
          existingFlag.name = name;
          await existingFlag.save();
          console.log(`✅ Feature flag '${key}' name updated to '${name}'`);
        } else {
          console.log(`❌ Feature flag '${key}' already exists`);
        }
        return;
      }

      const featureFlag = new this.featureFlagModel({
        key,
        name,
        enabled,
        description: description || `Feature flag for ${key}`,
      });

      await featureFlag.save();
      console.log(`✅ Feature flag '${key}' added successfully`);
      console.log(`   Key: ${key}`);
      console.log(`   Name: ${name}`);
      console.log(`   Enabled: ${enabled}`);
      console.log(
        `   Description: ${description || `Feature flag for ${key}`}`,
      );
    } catch (error) {
      console.error(`❌ Error adding feature flag '${key}':`, error.message);
    }
  }

  async removeFeatureFlag(key: string): Promise<void> {
    try {
      const result = await this.featureFlagModel.deleteOne({ key }).exec();

      if (result.deletedCount === 0) {
        console.log(`❌ Feature flag '${key}' not found`);
        return;
      }

      console.log(`✅ Feature flag '${key}' removed successfully`);
    } catch (error) {
      console.error(`❌ Error removing feature flag '${key}':`, error.message);
    }
  }

  async toggleFeatureFlag(key: string): Promise<void> {
    try {
      const featureFlag = await this.featureFlagModel.findOne({ key }).exec();

      if (!featureFlag) {
        console.log(`❌ Feature flag '${key}' not found`);
        return;
      }

      featureFlag.enabled = !featureFlag.enabled;
      await featureFlag.save();

      console.log(`✅ Feature flag '${key}' toggled successfully`);
      console.log(
        `   New status: ${featureFlag.enabled ? "ENABLED" : "DISABLED"}`,
      );
    } catch (error) {
      console.error(`❌ Error toggling feature flag '${key}':`, error.message);
    }
  }

  async enableFeatureFlag(key: string): Promise<void> {
    try {
      const featureFlag = await this.featureFlagModel.findOne({ key }).exec();

      if (!featureFlag) {
        console.log(`❌ Feature flag '${key}' not found`);
        return;
      }

      featureFlag.enabled = true;
      await featureFlag.save();

      console.log(`✅ Feature flag '${key}' enabled successfully`);
    } catch (error) {
      console.error(`❌ Error enabling feature flag '${key}':`, error.message);
    }
  }

  async disableFeatureFlag(key: string): Promise<void> {
    try {
      const featureFlag = await this.featureFlagModel.findOne({ key }).exec();

      if (!featureFlag) {
        console.log(`❌ Feature flag '${key}' not found`);
        return;
      }

      featureFlag.enabled = false;
      await featureFlag.save();

      console.log(`✅ Feature flag '${key}' disabled successfully`);
    } catch (error) {
      console.error(`❌ Error disabling feature flag '${key}':`, error.message);
    }
  }

  async listFeatureFlags(): Promise<void> {
    try {
      const flags = await this.featureFlagModel.find().sort({ key: 1 }).exec();

      if (flags.length === 0) {
        console.log("📋 No feature flags found");
        return;
      }

      console.log("📋 Feature Flags:");
      console.log("================");

      flags.forEach((flag, index) => {
        const status = flag.enabled ? "🟢 ENABLED" : "🔴 DISABLED";
        console.log(`${index + 1}. ${flag.key} - ${status}`);
        if (flag.name) {
          console.log(`   Name: ${flag.name}`);
        }
        if (flag.description) {
          console.log(`   Description: ${flag.description}`);
        }
        console.log("");
      });
    } catch (error) {
      console.error("❌ Error listing feature flags:", error.message);
    }
  }

  async updateFeatureFlagDescription(
    key: string,
    description: string,
  ): Promise<void> {
    try {
      const featureFlag = await this.featureFlagModel.findOne({ key }).exec();

      if (!featureFlag) {
        console.log(`❌ Feature flag '${key}' not found`);
        return;
      }

      featureFlag.description = description;
      await featureFlag.save();

      console.log(`✅ Feature flag '${key}' description updated successfully`);
      console.log(`   New description: ${description}`);
    } catch (error) {
      console.error(
        `❌ Error updating feature flag description for '${key}':`,
        error.message,
      );
    }
  }
}
