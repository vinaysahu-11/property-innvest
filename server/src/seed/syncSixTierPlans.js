/**
 * Non-destructive catalog sync:
 * 1) Upserts the 6 requested tiered PropertyPlan & Property records by code/name.
 * 2) Soft-archives legacy starter plans (isActive: false, isArchived: true) without deleting
 *    any documents so existing user investments referencing them remain 100% intact.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const PropertyPlan = require('../models/PropertyPlan');
const Property = require('../models/Property');
const { INITIAL_PLANS } = require('./seedData');

const LEGACY_CODES = [
  'emerald-smart-villa',
  'skyline-commercial-plaza',
  'greenway-coliving-hub',
  'horizon-logistics-park',
  'apex-sovereign-tower',
];

async function sync() {
  await connectDB();

  await PropertyPlan.updateMany(
    { code: { $in: LEGACY_CODES } },
    { $set: { isActive: false, isArchived: true, isFeatured: false } }
  );

  for (const plan of INITIAL_PLANS) {
    await PropertyPlan.updateOne(
      { code: plan.code },
      { $set: { ...plan, isArchived: false } },
      { upsert: true }
    );

    await Property.updateOne(
      { name: plan.name },
      {
        $setOnInsert: {
          name: plan.name,
          location: plan.location,
          description: plan.propertyOverview,
          category: plan.category,
          price: plan.investmentAmount,
          imageUrl: plan.imageUrl,
          totalUnits: plan.totalUnitsAvailable,
          availabilityStatus: 'available',
          isArchived: false,
        },
      },
      { upsert: true }
    );
  }

  const activePlans = await PropertyPlan.find({ isActive: true, isArchived: { $ne: true } })
    .sort({ sortOrder: 1 })
    .select('name investmentAmount durationDays expectedDailyReturn expectedTotalReturn');

  console.log('SYNCED ACTIVE PLANS:', activePlans);
  await mongoose.disconnect();
}

sync().catch((err) => {
  console.error('Sync failed:', err);
  process.exit(1);
});
