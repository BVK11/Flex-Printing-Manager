import React, { useEffect, useState, useCallback } from 'react';
import { GitBranch, Lock, Unlock, Trash2, Plus } from 'lucide-react';
import { leftoversApi, materialsApi, rollsApi } from '../api/services';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS } from '../constants/permissions';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Modal } from '../components/ui/Modal';
import { AlertBanner, PageLoader, ResponsiveTable } from '../components/ui/Feedback';
import { formatDate, getId, formatApiError } from '../utils/format';
import { formatDimPair } from '../utils/units';

export function LeftoversPage() {
  const { hasPermission, isModuleEnabled } = useAuth();
  const toast = useToast();

  const [pieces, setPieces] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [rolls, setRolls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ status: '', material_type_id: '', include_scrap: 'true', search: '' });

  const [lineage, setLineage] = useState(null);
  const [scrapTarget, setScrapTarget] = useState(null);
  const [scrapStatus, setScrapStatus] = useState('Scrap');
  const [scrapReason, setScrapReason] = useState('');
  const [showStandaloneScrap, setShowStandaloneScrap] = useState(false);
  const [standaloneScrap, setStandaloneScrap] = useState({ width: '', length: '', reason: '', source_roll_id: '' });
  const [conflictMsg, setConflictMsg] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [res, mats, rollsRes] = await Promise.all([
        leftoversApi.list({ ...filters, limit: 100 }),
        isModuleEnabled('materials_pricing_module') ? materialsApi.listMaterials() : Promise.resolve([]),
        isModuleEnabled('rolls_inventory_module') ? rollsApi.list({ limit: 100 }) : Promise.resolve({ items: [] }),
      ]);
      setPieces(res.items || []);
      setMaterials(mats || []);
      setRolls(rollsRes.items || []);
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setLoading(false);
    }
  }, [filters, toast]);

  useEffect(() => { load(); }, [load]);

  const openLineage = async (id) => {
    try {
      setLineage(await leftoversApi.get(id));
    } catch (err) {
      toast.error(formatApiError(err));
    }
  };

  const handleReserve = async (piece) => {
    setConflictMsg('');
    try {
      await leftoversApi.reserve(piece.id, { reason: `Reserved from UI` });
      toast.success(`Reserved ${piece.piece_code}.`);
      load();
    } catch (err) {
      setConflictMsg(formatApiError(err));
      toast.error(formatApiError(err));
    }
  };

  const handleRelease = async (piece) => {
    setConflictMsg('');
    try {
      await leftoversApi.release(piece.id, { reason: 'Reservation released' });
      toast.success(`Released reservation on ${piece.piece_code}.`);
      load();
    } catch (err) {
      toast.error(formatApiError(err));
    }
  };

  const handleScrapSubmit = async (e) => {
    e.preventDefault();
    try {
      await leftoversApi.scrap(scrapTarget.id, { status: scrapStatus, reason: scrapReason });
      toast.success(`${scrapTarget.piece_code} marked as ${scrapStatus}.`);
      setScrapTarget(null);
      setScrapReason('');
      load();
    } catch (err) {
      toast.error(formatApiError(err));
    }
  };

  const handleStandaloneScrap = async (e) => {
    e.preventDefault();
    try {
      await leftoversApi.recordStandaloneScrap({
        width: Number(standaloneScrap.width),
        length: Number(standaloneScrap.length),
        measurement_unit: 'feet',
        source_roll_id: standaloneScrap.source_roll_id || null,
        reason: standaloneScrap.reason,
      });
      toast.success('Scrap logged separately from reusable leftover inventory.');
      setShowStandaloneScrap(false);
      setStandaloneScrap({ width: '', length: '', reason: '', source_roll_id: '' });
    } catch (err) {
      toast.error(formatApiError(err));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Leftover Inventory &amp; Scrap</h1>
          <p className="text-sm text-slate-500">Track reusable rectangular pieces, parent-child lineage, reservations, and separate scrap.</p>
        </div>
        {hasPermission(PERMISSIONS.LEFTOVERS_SCRAP) && (
          <Button variant="danger" onClick={() => setShowStandaloneScrap(true)}>
            <Plus className="h-4 w-4" /> Log Scrap Separately
          </Button>
        )}
      </div>

      {conflictMsg && <AlertBanner type="warning" title="Reservation Conflict">{conflictMsg}</AlertBanner>}

      <Card>
        <div className="p-4 border-b border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input className="form-input" placeholder="Search WST-###, location..." value={filters.search} onChange={(e) => setFilters((p) => ({ ...p, search: e.target.value }))} />
          <select className="form-input" value={filters.material_type_id} onChange={(e) => setFilters((p) => ({ ...p, material_type_id: e.target.value }))}>
            <option value="">All Materials</option>
            {materials.map((m) => <option key={getId(m)} value={getId(m)}>{m.name}</option>)}
          </select>
          <select className="form-input" value={filters.status} onChange={(e) => setFilters((p) => ({ ...p, status: e.target.value }))}>
            <option value="">All Statuses</option>
            <option value="Available">Available</option>
            <option value="Reserved">Reserved</option>
            <option value="Partially Used">Partially Used</option>
            <option value="Fully Used">Fully Used</option>
            <option value="Damaged">Damaged</option>
            <option value="Scrap">Scrap</option>
            <option value="Reversed">Reversed</option>
          </select>
          <label className="inline-flex items-center gap-2 text-sm text-slate-600 px-2">
            <input
              type="checkbox"
              checked={filters.include_scrap === 'true'}
              onChange={(e) => setFilters((p) => ({ ...p, include_scrap: e.target.checked ? 'true' : 'false' }))}
              className="rounded border-slate-300 text-blue-600"
            />
            Show scrap / damaged
          </label>
        </div>

        {loading ? (
          <PageLoader />
        ) : (
          <ResponsiveTable
            emptyMessage="No leftover pieces match your filters."
            columns={[
              { key: 'piece_code', header: 'Piece ID', render: (r) => <span className="font-semibold text-slate-900">{r.piece_code}</span> },
              { key: 'material', header: 'Material', render: (r) => `${r.material_type_id?.name || ''} (${r.quality_category_id?.name || ''})` },
              { key: 'dims', header: 'Dimensions', render: (r) => `${formatDimPair(r.width_in, r.length_in, r.measurement_unit)} (${r.area_sqft} sq ft)` },
              { key: 'roll', header: 'Original Roll', render: (r) => r.original_roll_id?.roll_code || '—' },
              { key: 'parent', header: 'Parent Piece', render: (r) => r.parent_piece_id?.piece_code || <span className="text-slate-400">From roll</span> },
              { key: 'status', header: 'Status', render: (r) => <Badge>{r.status}</Badge> },
              { key: 'storage_location', header: 'Location' },
              {
                key: 'actions',
                header: 'Actions',
                render: (r) => (
                  <div className="flex items-center gap-1">
                    <Button size="sm" variant="ghost" onClick={() => openLineage(r.id)} title="View Lineage">
                      <GitBranch className="h-4 w-4 text-blue-600" />
                    </Button>
                    {r.status === 'Available' && hasPermission(PERMISSIONS.LEFTOVERS_RESERVE) && (
                      <Button size="sm" variant="ghost" onClick={() => handleReserve(r)} title="Reserve Piece">
                        <Lock className="h-4 w-4 text-orange-600" />
                      </Button>
                    )}
                    {r.status === 'Reserved' && hasPermission(PERMISSIONS.LEFTOVERS_RESERVE) && (
                      <Button size="sm" variant="ghost" onClick={() => handleRelease(r)} title="Release Reservation">
                        <Unlock className="h-4 w-4 text-green-700" />
                      </Button>
                    )}
                    {['Available', 'Reserved'].includes(r.status) && hasPermission(PERMISSIONS.LEFTOVERS_SCRAP) && (
                      <Button size="sm" variant="ghost" onClick={() => { setScrapTarget(r); setScrapStatus('Scrap'); setScrapReason(''); }} title="Mark Scrap / Damaged">
                        <Trash2 className="h-4 w-4 text-red-600" />
                      </Button>
                    )}
                  </div>
                ),
              },
            ]}
            rows={pieces}
          />
        )}
      </Card>

      {/* Parent-Child Lineage Modal */}
      <Modal open={Boolean(lineage)} onClose={() => setLineage(null)} title={`Material Lineage — ${lineage?.piece?.piece_code || ''}`} size="lg">
        {lineage && (
          <div className="space-y-4 text-sm">
            <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3">
              <p className="text-xs font-semibold text-blue-800 uppercase">Origin Roll</p>
              <p className="font-bold text-slate-900">{lineage.lineage.original_roll?.roll_code || '—'}</p>
              {lineage.piece.source_printing_record_id && (
                <p className="text-xs text-slate-600">Created by job: <strong>{lineage.piece.source_printing_record_id.printing_code}</strong></p>
              )}
            </div>

            {lineage.lineage.ancestors?.length > 0 && (
              <div>
                <h4 className="font-semibold text-slate-700 mb-1.5">Parent / Ancestor Pieces</h4>
                <div className="flex flex-wrap gap-2">
                  {lineage.lineage.ancestors.map((a) => (
                    <Badge key={a.id} variant="gray">{a.piece_code} ({formatDimPair(a.width_in, a.length_in, 'feet')})</Badge>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-lg border-2 border-green-400 bg-green-50 p-3">
              <p className="text-xs font-semibold text-green-800 uppercase">Current Piece</p>
              <p className="font-bold text-slate-900">{lineage.piece.piece_code} — {formatDimPair(lineage.piece.width_in, lineage.piece.length_in, 'feet')}</p>
              <Badge className="mt-1">{lineage.piece.status}</Badge>
            </div>

            {lineage.lineage.children?.length > 0 && (
              <div>
                <h4 className="font-semibold text-slate-700 mb-1.5">Child Leftover Pieces Cut From This Piece</h4>
                <div className="flex flex-wrap gap-2">
                  {lineage.lineage.children.map((c) => (
                    <Badge key={c.id} variant={c.status}>{c.piece_code}: {formatDimPair(c.width_in, c.length_in, 'feet')} ({c.status})</Badge>
                  ))}
                </div>
              </div>
            )}

            <div>
              <h4 className="font-semibold text-slate-700 mb-1.5">Transaction History</h4>
              <div className="space-y-1 max-h-48 overflow-y-auto">
                {(lineage.transactions || []).map((t) => (
                  <div key={t._id || t.id} className="rounded border px-3 py-1.5 text-xs flex justify-between gap-2">
                    <span><strong>{t.transaction_type}</strong> — {t.reason}</span>
                    <span className="text-slate-500 whitespace-nowrap">{formatDate(t.created_at)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Mark Piece Scrap/Damaged */}
      <Modal open={Boolean(scrapTarget)} onClose={() => setScrapTarget(null)} title={`Mark ${scrapTarget?.piece_code || ''} as Scrap / Damaged`}>
        <form onSubmit={handleScrapSubmit} className="space-y-4">
          <div>
            <label className="form-label">Status</label>
            <select className="form-input" value={scrapStatus} onChange={(e) => setScrapStatus(e.target.value)}>
              <option value="Scrap">Scrap (unusable)</option>
              <option value="Damaged">Damaged</option>
            </select>
          </div>
          <div>
            <label className="form-label">Mandatory Reason *</label>
            <textarea rows={3} required className="form-input" value={scrapReason} onChange={(e) => setScrapReason(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setScrapTarget(null)}>Cancel</Button>
            <Button type="submit" variant="danger">Confirm {scrapStatus}</Button>
          </div>
        </form>
      </Modal>

      {/* Standalone Scrap Modal */}
      <Modal open={showStandaloneScrap} onClose={() => setShowStandaloneScrap(false)} title="Record Unusable Scrap Separately">
        <form onSubmit={handleStandaloneScrap} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="form-label">Width (ft) *</label><input type="number" min="0.01" step="any" required className="form-input" value={standaloneScrap.width} onChange={(e) => setStandaloneScrap((p) => ({ ...p, width: e.target.value }))} /></div>
            <div><label className="form-label">Length (ft) *</label><input type="number" min="0.01" step="any" required className="form-input" value={standaloneScrap.length} onChange={(e) => setStandaloneScrap((p) => ({ ...p, length: e.target.value }))} /></div>
          </div>
          <div>
            <label className="form-label">Related Roll (Optional)</label>
            <select className="form-input" value={standaloneScrap.source_roll_id} onChange={(e) => setStandaloneScrap((p) => ({ ...p, source_roll_id: e.target.value }))}>
              <option value="">None</option>
              {rolls.map((r) => <option key={r.id} value={r.id}>{r.roll_code}</option>)}
            </select>
          </div>
          <div><label className="form-label">Mandatory Reason *</label><textarea rows={2} required className="form-input" value={standaloneScrap.reason} onChange={(e) => setStandaloneScrap((p) => ({ ...p, reason: e.target.value }))} /></div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShowStandaloneScrap(false)}>Cancel</Button>
            <Button type="submit" variant="danger">Log Scrap</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
