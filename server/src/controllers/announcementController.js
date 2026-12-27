const Announcement = require('../models/Announcement');
const memoryCache = require('../utils/memoryCache');

exports.listAnnouncements = async (req, res, next) => {
  try {
    const { value: payload } = await memoryCache.getOrSet('announcements:active', 60000, async () => {
      const announcements = await Announcement.find({ isActive: true })
        .select('title summary tag isPinned publishedAt')
        .sort({ isPinned: -1, publishedAt: -1 })
        .limit(20)
        .lean();
      return { success: true, announcements };
    });

    res.set('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    return res.json(payload);
  } catch (err) {
    next(err);
  }
};
