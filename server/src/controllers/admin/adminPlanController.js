const PropertyPlan = require('../../models/PropertyPlan');
const Investment = require('../../models/Investment');
const { logAdminAction } = require('../../utils/auditLogger');
const { computeYieldState } = require('../../utils/yieldSettlement');
const memoryCache = require('../../utils/memoryCache');

exports.listPlans = async (req, res, next) => {
  try {
    const plans = await PropertyPlan.find({ isArchived: { $ne: true } }).sort({ sortOrder: 1, createdAt: -1 });
    return res.json({ success: true, plans });
  } catch (err) {
    next(err);
  }
};

exports.createPlan = async (req, res, next) => {
  try {
    const {
      name,
      subtitle,
      category,
      badgeText,
      location,
      imageUrl,
      investmentAmount,
      minInvestment,
      maxInvestment,
      durationDays,
      expectedDailyReturn,
      expectedTotalReturn,
      payoutFrequency,
      riskRating,
      totalUnitsAvailable,
      isFeatured,
      propertyOverview,
      legalDisclosure,
      highlights,
      propertyId,
    } = req.body;

    if (!name || !location || !investmentAmount || !durationDays) {
      return res.status(400).json({
        success: false,
        message: 'Name, location, investment amount, and duration are required.',
      });
    }

    const code = `${String(name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')}-${Date.now().toString().slice(-4)}`;

    const invAmt = Number(investmentAmount);
    const dur = Number(durationDays);
    const daily = Number(expectedDailyReturn) || 0;
    const total = Number(expectedTotalReturn) || daily * dur;

    const plan = await PropertyPlan.create({
      code,
      propertyId: propertyId || null,
      name: String(name).trim(),
      subtitle: subtitle || 'Configured Property Investment Plan',
      category: category || 'Residential',
      badgeText: badgeText || (isFeatured ? 'FEATURED' : String(category || 'PROPERTY').toUpperCase()),
      location: String(location).trim(),
      imageUrl: imageUrl || '/images/properties/smart-villa.jpg',
      investmentAmount: invAmt,
      minInvestment: Number(minInvestment) || invAmt,
      maxInvestment: Number(maxInvestment) || invAmt * 10,
      durationDays: dur,
      expectedDailyReturn: daily,
      expectedTotalReturn: total,
      payoutFrequency: payoutFrequency || 'Credited on cycle completion',
      riskRating: riskRating || 'Moderate',
      totalUnitsAvailable: Number(totalUnitsAvailable) || 500,
      isFeatured: Boolean(isFeatured),
      isActive: true,
      propertyOverview: propertyOverview || '',
      legalDisclosure:
        legalDisclosure ||
        'Projected rental yield figures are estimates based on current tenancy agreements and configured plan parameters.',
      highlights: Array.isArray(highlights) ? highlights : [],
      sortOrder: Number(req.body.sortOrder) || 10,
    });

    await logAdminAction({
      req,
      action: 'PLAN_CREATED',
      targetType: 'PropertyPlan',
      targetId: plan._id,
      summary: `Created investment plan "${plan.name}" (₹${plan.investmentAmount} · ${plan.durationDays} days)`,
    });
    memoryCache.invalidatePrefix('plans:');

    return res.status(201).json({ success: true, message: 'Investment plan created.', plan });
  } catch (err) {
    next(err);
  }
};

exports.updatePlan = async (req, res, next) => {
  try {
    const plan = await PropertyPlan.findById(req.params.id);
    if (!plan) {
      return res.status(404).json({ success: false, message: 'Investment plan not found.' });
    }

    const fields = [
      'name',
      'subtitle',
      'category',
      'badgeText',
      'location',
      'imageUrl',
      'investmentAmount',
      'minInvestment',
      'maxInvestment',
      'durationDays',
      'expectedDailyReturn',
      'expectedTotalReturn',
      'payoutFrequency',
      'riskRating',
      'totalUnitsAvailable',
      'isFeatured',
      'isActive',
      'propertyOverview',
      'legalDisclosure',
      'highlights',
      'documents',
      'sortOrder',
    ];

    for (const key of fields) {
      if (req.body[key] !== undefined) {
        plan[key] = req.body[key];
      }
    }

    await plan.save();

    await logAdminAction({
      req,
      action: 'PLAN_UPDATED',
      targetType: 'PropertyPlan',
      targetId: plan._id,
      summary: `Updated investment plan "${plan.name}"`,
    });
    memoryCache.invalidatePrefix('plans:');

    return res.json({ success: true, message: 'Investment plan updated.', plan });
  } catch (err) {
    next(err);
  }
};

exports.togglePlanStatus = async (req, res, next) => {
  try {
    const plan = await PropertyPlan.findById(req.params.id);
    if (!plan) {
      return res.status(404).json({ success: false, message: 'Investment plan not found.' });
    }

    plan.isActive = !plan.isActive;
    await plan.save();
    memoryCache.invalidatePrefix('plans:');

    await logAdminAction({
      req,
      action: plan.isActive ? 'PLAN_ACTIVATED' : 'PLAN_DEACTIVATED',
      targetType: 'PropertyPlan',
      targetId: plan._id,
      summary: `${plan.isActive ? 'Activated' : 'Deactivated'} plan "${plan.name}"`,
    });

    return res.json({
      success: true,
      message: `Plan ${plan.isActive ? 'activated' : 'deactivated'}.`,
      plan,
    });
  } catch (err) {
    next(err);
  }
};

exports.listAllInvestments = async (req, res, next) => {
  try {
    const { status = 'all' } = req.query;
    const filter = {};
    if (['active', 'matured', 'cancelled'].includes(status)) {
      filter.status = status;
    }

    const investments = await Investment.find(filter)
      .populate('userId', 'fullName mobileNumber')
      .sort({ createdAt: -1 })
      .limit(100);

    const enriched = investments.map((inv) => ({
      ...inv.toObject(),
      yieldState: computeYieldState(inv),
    }));

    return res.json({ success: true, investments: enriched });
  } catch (err) {
    next(err);
  }
};
