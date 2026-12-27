import { useEffect, useState } from 'react';
import { Plus, Pencil, Archive, RotateCcw, Upload, FileText, X } from 'lucide-react';
import AdminLayout from '../../components/layout/AdminLayout';
import StatusBadge from '../../components/common/StatusBadge';
import adminApi from '../../api/adminAxios';
import { useToast } from '../../context/ToastContext';
import { extractApiError, formatINR } from '../../utils/format';

const EMPTY_FORM = {
  name: '',
  location: '',
  description: '',
  category: 'Residential',
  price: '2500',
  totalUnits: '500',
  availabilityStatus: 'available',
  imageUrl: '/images/properties/smart-villa.jpg',
  documents: [],
};

export default function AdminPropertiesPage() {
  const { showToast } = useToast();
  const [properties, setProperties] = useState([]);
  const [showArchived, setShowArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadProperties = async () => {
    setLoading(true);
    try {
      const { data } = await adminApi.get('/properties', {
        params: { showArchived: showArchived ? 'true' : 'false' },
      });
      setProperties(data.properties || []);
    } catch (err) {
      showToast(extractApiError(err, 'Failed to load properties.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProperties();
  }, [showArchived]);

  const handleFileUpload = async (file, type) => {
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const { data } = await adminApi.post('/properties/upload', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (type === 'image') {
        setForm((prev) => ({ ...prev, imageUrl: data.url }));
        showToast('Property image uploaded.', 'success');
      } else {
        setForm((prev) => ({
          ...prev,
          documents: [
            ...(prev.documents || []),
            { name: data.fileName, url: data.url, docType: 'PDF' },
          ],
        }));
        showToast('Property document attached.', 'success');
      }
    } catch (err) {
      showToast(extractApiError(err, 'Upload failed.'), 'error');
    } finally {
      setUploading(false);
    }
  };

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (prop) => {
    setEditingId(prop._id);
    setForm({
      name: prop.name,
      location: prop.location,
      description: prop.description || '',
      category: prop.category,
      price: String(prop.price),
      totalUnits: String(prop.totalUnits || 500),
      availabilityStatus: prop.availabilityStatus || 'available',
      imageUrl: prop.imageUrl,
      documents: prop.documents || [],
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        price: Number(form.price),
        totalUnits: Number(form.totalUnits),
      };
      if (editingId) {
        const { data } = await adminApi.put(`/properties/${editingId}`, payload);
        showToast(data.message, 'success');
      } else {
        const { data } = await adminApi.post('/properties', payload);
        showToast(data.message, 'success');
      }
      setModalOpen(false);
      await loadProperties();
    } catch (err) {
      showToast(extractApiError(err, 'Unable to save property.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveToggle = async (prop) => {
    try {
      const { data } = await adminApi.patch(`/properties/${prop._id}/archive`);
      showToast(data.message, 'success');
      await loadProperties();
    } catch (err) {
      showToast(extractApiError(err, 'Unable to archive/restore property.'), 'error');
    }
  };

  return (
    <AdminLayout
      title="Property Management"
      subtitle="Manage property assets, media, legal documents, pricing, and availability"
      actions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700"
          >
            {showArchived ? 'Hide Archived' : 'Show Archived'}
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm"
          >
            <Plus className="w-4 h-4" /> Add Property
          </button>
        </div>
      }
    >
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-72 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {properties.map((prop) => (
            <div
              key={prop._id}
              className={`bg-white rounded-2xl border shadow-sm overflow-hidden flex flex-col justify-between ${
                prop.isArchived ? 'border-amber-200 opacity-75' : 'border-slate-200'
              }`}
            >
              <div>
                <div className="relative aspect-[16/9] bg-slate-100">
                  <img src={prop.imageUrl} alt={prop.name} className="w-full h-full object-cover" />
                  <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-slate-900/75 text-white text-[10px] font-bold uppercase">
                    {prop.category}
                  </span>
                </div>
                <div className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900">{prop.name}</h3>
                      <p className="text-xs text-slate-500">{prop.location}</p>
                    </div>
                    <StatusBadge status={prop.isArchived ? 'archived' : prop.availabilityStatus} />
                  </div>
                  <p className="text-xs text-slate-600 line-clamp-2">{prop.description}</p>
                  <div className="pt-2 flex items-center justify-between text-xs border-t border-slate-100">
                    <span className="font-extrabold text-emerald-700">{formatINR(prop.price)} / unit</span>
                    <span className="text-slate-500">{prop.totalUnits} units · {prop.documents?.length || 0} docs</span>
                  </div>
                </div>
              </div>

              <div className="px-4 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => openEdit(prop)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-xs font-bold text-slate-700"
                >
                  <Pencil className="w-3.5 h-3.5" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => handleArchiveToggle(prop)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-amber-50 text-xs font-bold text-amber-700"
                >
                  {prop.isArchived ? (
                    <>
                      <RotateCcw className="w-3.5 h-3.5" /> Restore
                    </>
                  ) : (
                    <>
                      <Archive className="w-3.5 h-3.5" /> Archive
                    </>
                  )}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Property Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900">
                {editingId ? 'Edit Property Listing' : 'Add New Property'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Property Name</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Location</label>
                  <input
                    type="text"
                    required
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Category</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold outline-none"
                  >
                    <option value="Residential">Residential</option>
                    <option value="Commercial">Commercial</option>
                    <option value="Logistics">Logistics</option>
                    <option value="Mixed-Use">Mixed-Use</option>
                    <option value="Featured">Featured</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Property Price (₹)</label>
                  <input
                    type="number"
                    min={100}
                    required
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Total Units</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={form.totalUnits}
                    onChange={(e) => setForm({ ...form, totalUnits: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Availability</label>
                  <select
                    value={form.availabilityStatus}
                    onChange={(e) => setForm({ ...form, availabilityStatus: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold outline-none"
                  >
                    <option value="available">Available</option>
                    <option value="limited">Limited</option>
                    <option value="sold_out">Sold Out</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-600 mb-1">Description</label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-medium outline-none focus:border-emerald-600"
                />
              </div>

              {/* Property Image URL + File Upload */}
              <div>
                <label className="block font-bold text-slate-600 mb-1">Property Image</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={form.imageUrl}
                    onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                    placeholder="Image URL or upload file"
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-medium"
                  />
                  <label className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-100 hover:bg-slate-200 font-bold cursor-pointer inline-flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploading ? '...' : 'Upload'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleFileUpload(e.target.files?.[0], 'image')}
                    />
                  </label>
                </div>
              </div>

              {/* Property Documents PDF Upload */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-600">Property Documents (PDF / Deeds)</label>
                  <label className="text-emerald-700 hover:text-emerald-900 font-bold cursor-pointer inline-flex items-center gap-1">
                    <Upload className="w-3.5 h-3.5" /> Attach Document
                    <input
                      type="file"
                      accept=".pdf,image/*"
                      className="hidden"
                      onChange={(e) => handleFileUpload(e.target.files?.[0], 'doc')}
                    />
                  </label>
                </div>
                <div className="space-y-1.5">
                  {(form.documents || []).map((doc, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
                    >
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 truncate">
                        <FileText className="w-3.5 h-3.5 text-emerald-600" />
                        {doc.name}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            documents: prev.documents.filter((_, i) => i !== idx),
                          }))
                        }
                        className="text-rose-600 font-bold"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 font-bold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm disabled:opacity-60"
                >
                  {saving ? 'Saving...' : editingId ? 'Update Property' : 'Create Property'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
