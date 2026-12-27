const PropertyPlan = require('../models/PropertyPlan');
const { getPlatformRules } = require('../utils/eligibilityUtils');
const memoryCache = require('../utils/memoryCache');

exports.listPlans = async (req, res, next) => {
  try {
    const { category = 'All', featured = '' } = req.query;
    const cacheKey = `plans:list:${category}:${featured}`;

    const { value: payload } = await memoryCache.getOrSet(cacheKey, 60000, async () => {
      const filter = { isActive: true, isArchived: false };
      if (category && category !== 'All') {
        filter.category = category;
      }
      if (featured === 'true') {
        filter.isFeatured = true;
      }

      const [plans, rules] = await Promise.all([
        PropertyPlan.find(filter)
          .select('-__v')
          .sort({ sortOrder: 1, createdAt: 1 })
          .lean(),
        getPlatformRules(),
      ]);

      return {
        success: true,
        plans,
        platformNotice: {
          requiredReferrals: rules.referralTarget.requiredReferrals,
          enforceForWithdrawal: rules.referralTarget.enforceForWithdrawal,
          requireFirstPlanCompletion: rules.referralTarget.requireFirstPlanCompletion,
          minDepositAmount: rules.minDepositAmount,
          eligiblePlanMinAmount: rules.commissionSettings.eligiblePlanMinAmount,
          flatCommissionAmount: rules.commissionSettings.flatCommissionAmount,
          commissionMode: rules.commissionSettings.mode,
          signupBonusRestrictionNote: rules.signupBonus.usageRestrictionNote,
        },
      };
    });

    res.set('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    return res.json(payload);
  } catch (err) {
    next(err);
  }
};

exports.getPlanById = async (req, res, next) => {
  try {
    const cacheKey = `plans:detail:${req.params.id}`;
    const { value: payload } = await memoryCache.getOrSet(cacheKey, 60000, async () => {
      const [plan, rules] = await Promise.all([
        PropertyPlan.findById(req.params.id).select('-__v').lean(),
        getPlatformRules(),
      ]);
      if (!plan || !plan.isActive || plan.isArchived) {
        return null;
      }
      return {
        success: true,
        plan,
        platformNotice: {
          requiredReferrals: rules.referralTarget.requiredReferrals,
          enforceForWithdrawal: rules.referralTarget.enforceForWithdrawal,
          requireFirstPlanCompletion: rules.referralTarget.requireFirstPlanCompletion,
          minDepositAmount: rules.minDepositAmount,
          eligiblePlanMinAmount: rules.commissionSettings.eligiblePlanMinAmount,
          flatCommissionAmount: rules.commissionSettings.flatCommissionAmount,
          commissionMode: rules.commissionSettings.mode,
          signupBonusRestrictionNote: rules.signupBonus.usageRestrictionNote,
        },
      };
    });

    if (!payload) {
      return res.status(404).json({ success: false, message: 'Property investment plan not found.' });
    }
    res.set('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    return res.json(payload);
  } catch (err) {
    next(err);
  }
};
