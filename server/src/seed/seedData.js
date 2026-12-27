const bcrypt = require('bcryptjs');
const PropertyPlan = require('../models/PropertyPlan');
const Property = require('../models/Property');
const Announcement = require('../models/Announcement');
const PlatformConfig = require('../models/PlatformConfig');
const Commission = require('../models/Commission');
const User = require('../models/User');
const businessRules = require('../config/businessRules');

const INITIAL_PLANS = [
  {
    code: 'basic-plan',
    name: 'Basic',
    subtitle: 'Entry Residential Unit · 7-Day Cycle',
    category: 'Residential',
    badgeText: 'BASIC',
    location: 'Whitefield Tech Corridor, Bengaluru',
    imageUrl: '/images/properties/smart-villa.jpg',
    investmentAmount: 199,
    minInvestment: 199,
    maxInvestment: 1990,
    durationDays: 7,
    expectedDailyReturn: 38,
    expectedTotalReturn: 269,
    projectedAnnualYieldPercent: 35.2,
    payoutFrequency: 'Credited on cycle completion',
    riskRating: 'Low-Moderate',
    totalUnitsAvailable: 2000,
    unitsSold: 412,
    isFeatured: false,
    isActive: true,
    highlights: [
      'Entry-level ₹199 fractional residential share',
      '7-day short duration cycle',
      'Daily accrual claimable to wallet',
      'Documented tenancy-backed plan terms',
    ],
    propertyOverview:
      'Entry-level fractional allocation in managed smart residential apartments in East Bengaluru, structured for a 7-day introductory cycle.',
    sortOrder: 1,
  },
  {
    code: 'bronze-plan',
    name: 'Bronze',
    subtitle: 'Urban Studio Tier · 7-Day Cycle',
    category: 'Residential',
    badgeText: 'BRONZE',
    location: 'Electronic City, Bengaluru',
    imageUrl: '/images/properties/coliving-hub.jpg',
    investmentAmount: 399,
    minInvestment: 399,
    maxInvestment: 3990,
    durationDays: 7,
    expectedDailyReturn: 77,
    expectedTotalReturn: 539,
    projectedAnnualYieldPercent: 35.1,
    payoutFrequency: 'Credited on cycle completion',
    riskRating: 'Low-Moderate',
    totalUnitsAvailable: 1500,
    unitsSold: 318,
    isFeatured: false,
    isActive: true,
    highlights: [
      '₹399 fractional co-living studio allocation',
      '7-day short duration cycle',
      'Automated tenant rent tracking',
      'Daily accrual claimable anytime',
    ],
    propertyOverview:
      'Managed urban co-living studio units near Bengaluru IT corridors designed for steady 7-day rental distribution cycles.',
    sortOrder: 2,
  },
  {
    code: 'silver-plan',
    name: 'Silver ⭐',
    subtitle: 'Featured Popular Plan · 7-Day Cycle',
    category: 'Featured',
    badgeText: 'SILVER ⭐ FEATURED',
    location: 'Hitech City, Hyderabad',
    imageUrl: '/images/properties/smart-villa.jpg',
    investmentAmount: 599,
    minInvestment: 599,
    maxInvestment: 5990,
    durationDays: 7,
    expectedDailyReturn: 127,
    expectedTotalReturn: 890,
    projectedAnnualYieldPercent: 48.6,
    payoutFrequency: 'Credited on cycle completion',
    riskRating: 'Low-Moderate',
    totalUnitsAvailable: 1200,
    unitsSold: 386,
    isFeatured: true,
    isActive: true,
    highlights: [
      'Most popular featured ₹599 property tier',
      '7-day fast cycle with daily accrual',
      'Prime IT corridor residential occupancy',
      'Instant wallet settlement on claim',
    ],
    propertyOverview:
      'Featured Silver property portfolio offering fractional participation in high-occupancy smart residences in Hyderabad.',
    sortOrder: 3,
  },
  {
    code: 'gold-plan',
    name: 'Gold',
    subtitle: 'Commercial Suite · 10-Day Cycle',
    category: 'Commercial',
    badgeText: 'GOLD',
    location: 'GIFT City, Gandhinagar',
    imageUrl: '/images/properties/commercial-plaza.jpg',
    investmentAmount: 799,
    minInvestment: 799,
    maxInvestment: 7990,
    durationDays: 10,
    expectedDailyReturn: 139,
    expectedTotalReturn: 1390,
    projectedAnnualYieldPercent: 74.0,
    payoutFrequency: 'Credited on cycle completion',
    riskRating: 'Moderate',
    totalUnitsAvailable: 1000,
    unitsSold: 274,
    isFeatured: false,
    isActive: true,
    highlights: [
      'Commercial retail & office suite exposure',
      '10-day configured tenure',
      'Corporate anchor tenancy',
      'Daily distribution tracking',
    ],
    propertyOverview:
      'Fractional participation in commercial retail suites inside Gandhinagar IFSC financial district with 10-day configured cycles.',
    sortOrder: 4,
  },
  {
    code: 'diamond-plan',
    name: 'Diamond',
    subtitle: 'Logistics Hub · 15-Day Cycle',
    category: 'Logistics',
    badgeText: 'DIAMOND',
    location: 'Chakan Industrial Belt, Pune',
    imageUrl: '/images/properties/logistics-park.jpg',
    investmentAmount: 999,
    minInvestment: 999,
    maxInvestment: 9990,
    durationDays: 15,
    expectedDailyReturn: 230,
    expectedTotalReturn: 3450,
    projectedAnnualYieldPercent: 245.3,
    payoutFrequency: 'Credited on cycle completion',
    riskRating: 'Moderate',
    totalUnitsAvailable: 900,
    unitsSold: 215,
    isFeatured: false,
    isActive: true,
    highlights: [
      'Grade-A solar logistics warehousing asset',
      '15-day industrial lease cycle',
      'Triple-net commercial contracts',
      'Daily accrual to investor wallet',
    ],
    propertyOverview:
      'High-demand sustainable warehousing and fulfilment hub serving Pune industrial & EV logistics partners.',
    sortOrder: 5,
  },
  {
    code: 'platinum-plan',
    name: 'Platinum',
    subtitle: 'Tech Park Wing · 15-Day Cycle',
    category: 'Commercial',
    badgeText: 'PLATINUM',
    location: 'Outer Ring Road, Bengaluru',
    imageUrl: '/images/properties/commercial-plaza.jpg',
    investmentAmount: 1499,
    minInvestment: 1499,
    maxInvestment: 14990,
    durationDays: 15,
    expectedDailyReturn: 270,
    expectedTotalReturn: 4050,
    projectedAnnualYieldPercent: 170.2,
    payoutFrequency: 'Credited on cycle completion',
    riskRating: 'Moderate',
    totalUnitsAvailable: 800,
    unitsSold: 189,
    isFeatured: false,
    isActive: true,
    highlights: [
      'LEED Gold IT business park participation',
      '15-day configured tenure',
      'Enterprise tenant lease covenants',
      'Zero management overhead',
    ],
    propertyOverview:
      'Class-A technology park floorplate participation leased to enterprise software & financial services teams.',
    sortOrder: 6,
  },
  {
    code: 'royal-plan',
    name: 'Royal',
    subtitle: 'Boutique Hospitality Residences · 20-Day Cycle',
    category: 'Residential',
    badgeText: 'ROYAL',
    location: 'Jubilee Hills, Hyderabad',
    imageUrl: '/images/properties/coliving-hub.jpg',
    investmentAmount: 1999,
    minInvestment: 1999,
    maxInvestment: 19990,
    durationDays: 20,
    expectedDailyReturn: 360,
    expectedTotalReturn: 7200,
    projectedAnnualYieldPercent: 260.2,
    payoutFrequency: 'Credited on cycle completion',
    riskRating: 'Moderate',
    totalUnitsAvailable: 650,
    unitsSold: 142,
    isFeatured: false,
    isActive: true,
    highlights: [
      'Executive serviced residence portfolio',
      '20-day managed hospitality cycle',
      'High corporate stay occupancy',
      'Daily wallet yield settlement',
    ],
    propertyOverview:
      'Upscale serviced executive residences catering to corporate leadership and visiting consultants in Jubilee Hills.',
    sortOrder: 7,
  },
  {
    code: 'luxury-plan',
    name: 'Luxury',
    subtitle: 'Solar Luxury Villas · 30-Day Cycle',
    category: 'Residential',
    badgeText: 'LUXURY',
    location: 'Koramangala, Bengaluru',
    imageUrl: '/images/properties/smart-villa.jpg',
    investmentAmount: 2999,
    minInvestment: 2999,
    maxInvestment: 29990,
    durationDays: 30,
    expectedDailyReturn: 440,
    expectedTotalReturn: 13200,
    projectedAnnualYieldPercent: 340.1,
    payoutFrequency: 'Credited on cycle completion',
    riskRating: 'Growth',
    totalUnitsAvailable: 500,
    unitsSold: 118,
    isFeatured: false,
    isActive: true,
    highlights: [
      'Smart luxury villa enclave allocation',
      '30-day residential lease tenure',
      'Independent asset valuation reports',
      'Full transparent transaction tracking',
    ],
    propertyOverview:
      'Prime luxury residential villa units equipped with smart automation and solar infrastructure in Central Bengaluru.',
    sortOrder: 8,
  },
  {
    code: 'elite-plan',
    name: 'Elite',
    subtitle: 'Eco Industrial Park · 30-Day Cycle',
    category: 'Logistics',
    badgeText: 'ELITE',
    location: 'Sriperumbudur Corridor, Chennai',
    imageUrl: '/images/properties/logistics-park.jpg',
    investmentAmount: 4999,
    minInvestment: 4999,
    maxInvestment: 49990,
    durationDays: 30,
    expectedDailyReturn: 590,
    expectedTotalReturn: 17700,
    projectedAnnualYieldPercent: 254.1,
    payoutFrequency: 'Credited on cycle completion',
    riskRating: 'Growth',
    totalUnitsAvailable: 350,
    unitsSold: 76,
    isFeatured: false,
    isActive: true,
    highlights: [
      'Large-scale automated supply chain park',
      '30-day institutional lease cycle',
      'Rooftop solar microgrid cost efficiency',
      'Priority investor reporting',
    ],
    propertyOverview:
      'High-capacity industrial logistics park leased to automotive and electronics manufacturing supply chains.',
    sortOrder: 9,
  },
  {
    code: 'signature-plan',
    name: 'Signature',
    subtitle: 'Flagship Sovereign REIT · 30-Day Cycle',
    category: 'Mixed-Use',
    badgeText: 'SIGNATURE',
    location: 'BKC Annex, Mumbai',
    imageUrl: '/images/properties/commercial-plaza.jpg',
    investmentAmount: 9999,
    minInvestment: 9999,
    maxInvestment: 99990,
    durationDays: 30,
    expectedDailyReturn: 910,
    expectedTotalReturn: 27300,
    projectedAnnualYieldPercent: 173.0,
    payoutFrequency: 'Credited on cycle completion',
    riskRating: 'Growth',
    totalUnitsAvailable: 250,
    unitsSold: 44,
    isFeatured: false,
    isActive: true,
    highlights: [
      'Flagship Mumbai financial corridor mixed-use tower',
      '30-day top-tier allocation cycle',
      'Diversified banking & corporate tenants',
      'Dedicated priority support',
    ],
    propertyOverview:
      'Signature institutional mixed-use commercial tower allocation in Mumbai BKC Annex for high-value portfolio builders.',
    sortOrder: 10,
  },
];

const INITIAL_ANNOUNCEMENTS = [
  {
    title: 'Razorpay Instant UPI & NetBanking Deposits Live',
    summary:
      'Add funds securely via UPI, Cards, or NetBanking starting from ₹250 with server-side signature verification and instant wallet credit.',
    tag: 'Security',
    isPinned: true,
    isActive: true,
  },
  {
    title: '10 Property Investment Plans Live From ₹199 to ₹9,999',
    summary:
      'Explore property allocations starting at ₹199 across 7 to 30-day configured tenures. New investors also receive a ₹50 promotional signup bonus and 10-day scratch card rewards.',
    tag: 'New Property',
    isPinned: false,
    isActive: true,
  },
  {
    title: 'Bank Withdrawal Processing & Referral Rewards',
    summary:
      'Add and verify your bank account under My Account > Bank accounts for smooth withdrawals. Invite unlimited partners to earn ₹15 per verified deposit.',
    tag: 'Payout',
    isPinned: false,
    isActive: true,
  },
];

/**
 * Safely seeds initial property plans and announcements ONLY when the
 * collections are completely empty, so existing database data is never modified.
 */
async function ensureInitialSeed() {
  const planCount = await PropertyPlan.countDocuments();
  if (planCount === 0) {
    await PropertyPlan.insertMany(INITIAL_PLANS);
    console.log('[Seed] Inserted initial property plans:', INITIAL_PLANS.length);
  }

  const propertyCount = await Property.countDocuments();
  if (propertyCount === 0) {
    const propertiesFromPlans = INITIAL_PLANS.map((p) => ({
      name: p.name,
      location: p.location,
      description: p.propertyOverview,
      category: p.category,
      price: p.investmentAmount,
      imageUrl: p.imageUrl,
      totalUnits: p.totalUnitsAvailable,
      availabilityStatus: 'available',
      isArchived: false,
    }));
    await Property.insertMany(propertiesFromPlans);
    console.log('[Seed] Inserted initial properties:', propertiesFromPlans.length);
  }

  const announcementCount = await Announcement.countDocuments();
  if (announcementCount === 0) {
    await Announcement.insertMany(INITIAL_ANNOUNCEMENTS);
    console.log('[Seed] Inserted initial announcements:', INITIAL_ANNOUNCEMENTS.length);
  }

  const configCount = await PlatformConfig.countDocuments({ key: 'default' });
  if (configCount === 0) {
    await PlatformConfig.create({
      key: 'default',
      referralRates: {
        level1: businessRules.REFERRAL.LEVEL_RATES[1],
        level2: businessRules.REFERRAL.LEVEL_RATES[2],
        level3: businessRules.REFERRAL.LEVEL_RATES[3],
      },
      referralDisclosure: businessRules.REFERRAL.DISCLOSURE,
      signupBonusSettings: {
        enabled: businessRules.SIGNUP_BONUS.ENABLED,
        amount: businessRules.SIGNUP_BONUS.AMOUNT,
        withdrawable: businessRules.SIGNUP_BONUS.WITHDRAWABLE,
        usageRestrictionNote: businessRules.SIGNUP_BONUS.USAGE_RESTRICTION,
      },
      minDepositAmount: businessRules.RECHARGE.MIN_AMOUNT,
      referralTargetSettings: {
        requiredReferrals: businessRules.REFERRAL.REQUIRED_TARGET,
        enforceForWithdrawal: businessRules.REFERRAL.ENFORCE_FOR_WITHDRAWAL,
        requireFirstPlanCompletion: businessRules.REFERRAL.REQUIRE_FIRST_PLAN_COMPLETION,
      },
      commissionSettings: {
        mode: businessRules.REFERRAL.COMMISSION_MODE,
        flatCommissionAmount: businessRules.REFERRAL.FLAT_COMMISSION_AMOUNT,
        requireAdminApproval: businessRules.REFERRAL.REQUIRE_ADMIN_APPROVAL,
        eligiblePlanMinAmount: businessRules.REFERRAL.ELIGIBLE_PLAN_MIN_AMOUNT,
      },
      scratchCardSettings: {
        welcomeBonus: businessRules.SCRATCH_CARD.WELCOME_BONUS,
        milestoneBonus: businessRules.SCRATCH_CARD.MILESTONE_BONUS,
        dailyRewardTiers: businessRules.SCRATCH_CARD.DAILY_REWARD_TIERS,
        expiryDays: businessRules.SCRATCH_CARD.EXPIRY_DAYS,
      },
    });
    console.log('[Seed] Inserted default platform configuration');
  } else {
    // Non-destructively add newly introduced config sections if missing on existing PlatformConfig
    await PlatformConfig.updateOne(
      { key: 'default', minDepositAmount: { $exists: false } },
      {
        $set: {
          minDepositAmount: businessRules.RECHARGE.MIN_AMOUNT,
          signupBonusSettings: {
            enabled: businessRules.SIGNUP_BONUS.ENABLED,
            amount: businessRules.SIGNUP_BONUS.AMOUNT,
            withdrawable: businessRules.SIGNUP_BONUS.WITHDRAWABLE,
            usageRestrictionNote: businessRules.SIGNUP_BONUS.USAGE_RESTRICTION,
          },
          referralTargetSettings: {
            requiredReferrals: businessRules.REFERRAL.REQUIRED_TARGET,
            enforceForWithdrawal: businessRules.REFERRAL.ENFORCE_FOR_WITHDRAWAL,
          },
          commissionSettings: {
            requireAdminApproval: businessRules.REFERRAL.REQUIRE_ADMIN_APPROVAL,
            eligiblePlanMinAmount: businessRules.REFERRAL.ELIGIBLE_PLAN_MIN_AMOUNT,
          },
        },
      }
    );

    // Upgrade untouched legacy 7-tier daily scratch config to the 10-day schedule cleanly
    await PlatformConfig.updateOne(
      {
        key: 'default',
        'scratchCardSettings.dailyRewardTiers': [10, 15, 20, 25, 30, 40, 50],
      },
      {
        $set: {
          'scratchCardSettings.dailyRewardTiers': businessRules.SCRATCH_CARD.DAILY_REWARD_TIERS,
        },
      }
    );

    // Non-destructively upgrade referral & commission settings to flat ₹15 deposit commission + post-first-plan target
    await PlatformConfig.updateOne(
      { key: 'default', 'commissionSettings.flatCommissionAmount': { $exists: false } },
      {
        $set: {
          'commissionSettings.mode': businessRules.REFERRAL.COMMISSION_MODE,
          'commissionSettings.flatCommissionAmount': businessRules.REFERRAL.FLAT_COMMISSION_AMOUNT,
          'commissionSettings.requireAdminApproval': businessRules.REFERRAL.REQUIRE_ADMIN_APPROVAL,
          'referralTargetSettings.requireFirstPlanCompletion':
            businessRules.REFERRAL.REQUIRE_FIRST_PLAN_COMPLETION,
          referralDisclosure: businessRules.REFERRAL.DISCLOSURE,
        },
      }
    );
  }

  // Upgrade non-partial Commission investment unique index safely so multiple deposit commissions work cleanly
  const commIndexes = await Commission.collection.indexes();
  const legacyInvIdx = commIndexes.find(
    (idx) => idx.name === 'beneficiaryUserId_1_investmentId_1_level_1' && !idx.partialFilterExpression
  );
  if (legacyInvIdx) {
    await Commission.collection.dropIndex('beneficiaryUserId_1_investmentId_1_level_1');
  }
  await Commission.syncIndexes();

  // Non-destructively update untouched daily-claim wording on existing PropertyPlans to end-of-cycle settlement
  await PropertyPlan.updateMany(
    {
      payoutFrequency: {
        $in: ['Daily accrual (claimable anytime)', 'Daily accrual (claimable to wallet)'],
      },
    },
    { $set: { payoutFrequency: 'Credited on cycle completion' } }
  );

  const adminCount = await User.countDocuments({ role: 'admin' });
  if (adminCount === 0) {
    const adminUsername = (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase();
    const adminMobile = (process.env.ADMIN_MOBILE || '9999999999').trim();
    const adminPassword = process.env.ADMIN_PASSWORD || 'Admin@12345';
    const [passwordHash, recoveryPinHash] = await Promise.all([
      bcrypt.hash(adminPassword, 10),
      bcrypt.hash('999999', 10),
    ]);

    await User.create({
      fullName: 'Platform Administrator',
      username: adminUsername,
      mobileNumber: adminMobile,
      passwordHash,
      recoveryPinHash,
      referralCode: 'ADMIN1',
      role: 'admin',
      status: 'active',
    });
    console.log(`[Seed] Created initial admin account (${adminUsername} / ${adminMobile})`);
  }
}

module.exports = { ensureInitialSeed, INITIAL_PLANS, INITIAL_ANNOUNCEMENTS };
