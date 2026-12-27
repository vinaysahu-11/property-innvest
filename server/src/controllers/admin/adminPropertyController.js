const Property = require('../../models/Property');
const { logAdminAction } = require('../../utils/auditLogger');

exports.listProperties = async (req, res, next) => {
  try {
    const { search = '', category = 'All', showArchived = 'false' } = req.query;
    const filter = {};
    if (showArchived !== 'true') {
      filter.isArchived = { $ne: true };
    }
    if (category && category !== 'All') {
      filter.category = category;
    }
    if (search.trim()) {
      const rx = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: rx }, { location: rx }];
    }

    const properties = await Property.find(filter).sort({ createdAt: -1 });
    return res.json({ success: true, properties });
  } catch (err) {
    next(err);
  }
};

exports.uploadPropertyAsset = async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'No file uploaded.' });
  }
  const url = `/uploads/properties/${req.file.filename}`;
  return res.status(201).json({
    success: true,
    url,
    fileName: req.file.originalname,
    mimeType: req.file.mimetype,
  });
};

exports.createProperty = async (req, res, next) => {
  try {
    const { name, location, description, category, price, imageUrl, totalUnits, availabilityStatus, documents } =
      req.body;

    if (!name || !location || !price) {
      return res.status(400).json({
        success: false,
        message: 'Property name, location, and price are required.',
      });
    }

    const property = await Property.create({
      name: String(name).trim(),
      location: String(location).trim(),
      description: String(description || '').trim(),
      category: category || 'Residential',
      price: Number(price),
      imageUrl: imageUrl || '/images/properties/smart-villa.jpg',
      totalUnits: Number(totalUnits) || 500,
      availabilityStatus: availabilityStatus || 'available',
      documents: Array.isArray(documents) ? documents : [],
    });

    await logAdminAction({
      req,
      action: 'PROPERTY_CREATED',
      targetType: 'Property',
      targetId: property._id,
      summary: `Added property listing "${property.name}" (${property.location})`,
    });

    return res.status(201).json({ success: true, message: 'Property created.', property });
  } catch (err) {
    next(err);
  }
};

exports.updateProperty = async (req, res, next) => {
  try {
    const property = await Property.findById(req.params.id);
    if (!property) {
      return res.status(404).json({ success: false, message: 'Property not found.' });
    }

    const allowed = [
      'name',
      'location',
      'description',
      'category',
      'price',
      'imageUrl',
      'totalUnits',
      'availabilityStatus',
      'documents',
      'isArchived',
    ];
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        property[key] = req.body[key];
      }
    }

    await property.save();
    await logAdminAction({
      req,
      action: 'PROPERTY_UPDATED',
      targetType: 'Property',
      targetId: property._id,
      summary: `Updated property listing "${property.name}"`,
    });

    return res.json({ success: true, message: 'Property updated.', property });
  } catch (err) {
    next(err);
  }
};

exports.toggleArchiveProperty = async (req, res, next) => {
  try {
    const property = await Property.findById(req.params.id);
    if (!property) {
      return res.status(404).json({ success: false, message: 'Property not found.' });
    }

    property.isArchived = !property.isArchived;
    await property.save();

    await logAdminAction({
      req,
      action: property.isArchived ? 'PROPERTY_ARCHIVED' : 'PROPERTY_RESTORED',
      targetType: 'Property',
      targetId: property._id,
      summary: `${property.isArchived ? 'Archived' : 'Restored'} property "${property.name}"`,
    });

    return res.json({
      success: true,
      message: property.isArchived ? 'Property archived.' : 'Property restored.',
      property,
    });
  } catch (err) {
    next(err);
  }
};
