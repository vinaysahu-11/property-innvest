/**
 * Non-destructive catalog sync for the 10 requested tiered plans:
 * Upserts Basic..Signature and soft-archives previous catalog items without deleting documents
 * so existing investments remain completely preserved.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const PropertyPlan = require('../models/PropertyPlan');
const Property = require('../models/Property');
const { INITIAL_PLANS } = require('./seedData');

const ACTIVE_CODES = INITIAL_PLANS.map((p) => p.code);

async function sync() {
  await connectDB();

  await PropertyPlan.updateMany(
    { code: { $nin: ACTIVE_CODES } },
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
    .select('name investmentAmount durationDays expectedDailyReturn expectedTotalReturn isFeatured');

  console.log('SYNCED 10 ACTIVE PLANS:', activePlans);
  await mongoose.disconnect();
}

sync().catch((err) => {
  console.error('Sync failed:', err);
  process.exit(1);
});
