import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, CheckCircle2, RotateCw, Scissors, Cylinder, Plus, Trash2 } from 'lucide-react';
import {
  materialsApi,
  machinesApi,
  customersApi,
  pricingApi,
  settingsApi,
  leftoversApi,
  printingApi,
} from '../api/services';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS } from '../constants/permissions';
import { Card, CardHeader, CardBody } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { DimensionInput } from '../components/ui/DimensionInput';
import { AlertBanner, PageLoader } from '../components/ui/Feedback';
import { CutLayoutPreview } from '../components/cutting/CutLayoutPreview';
import { toInches, calcAreaSqFt, inchesToFeet, formatDimPair, buildDimensionPayload } from '../utils/units';
import { formatINR, formatApiError, getId, toNum, toInputDate } from '../utils/format';

/**
 * Guided PRD Section 18 Printing Job workflow:
 *  1. Enter dimensions (feet / inches / mixed)
 *  2. Select DB-driven Material Type, Quality Category, and separate Printing Mode
 *  3. Select compatibility-filtered Machine
 *  4. Leftover-first search (exact, larger cuttable, rotated when allowed) with SVG rectangular preview
 *  5. New-roll fallback when no suitable leftover exists
 *  6. Confirm cut remainders + optional separate unusable scrap
 *  7. INR calculation (with permission-gated rate/total override) + initial/partial payment
 *  8. Clear 403 / 409 / 422 error display on submit
 */
export function AddPrintingJobPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const canOverridePrice =
    hasPermission(PERMISSIONS.PRINTING_OVERRIDE_PRICE) || hasPermission(PERMISSIONS.PRICING_MANAGE);

  // Reference data from DB (no hardcoded material/quality enums!)
  const [loadingRef, setLoadingRef] = useState(true);
  const [materials, setMaterials] = useState([]);
  const [qualities, setQualities] = useState([]);
  const [machines, setMachines] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [pricingRules, setPricingRules] = useState([]);
  const [printingModes, setPrintingModes] = useState(['Colour', 'Black & White']);
  const [paymentMethods, setPaymentMethods] = useState(['Cash', 'UPI', 'Bank transfer']);

  // Form state
  const [unit, setUnit] = useState('feet');
  const [widthDim, setWidthDim] = useState({ value: '4', feet: '4', inches: '0' });
  const [lengthDim, setLengthDim] = useState({ value: '4', feet: '4', inches: '0' });
  const [materialTypeId, setMaterialTypeId] = useState('');
  const [qualityCategoryId, setQualityCategoryId] = useState('');
  const [printingMode, setPrintingMode] = useState('Colour');
  const [machineId, setMachineId] = useState('');
  const [allowRotation, setAllowRotation] = useState(true);
  const [cutStrategy, setCutStrategy] = useState('vertical');

  const [printingDate, setPrintingDate] = useState(toInputDate());
  const [customerId, setCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [notes, setNotes] = useState('');

  // Leftover-first search results
  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState(null);
  const [searchError, setSearchError] = useState('');
  const [selectedSource, setSelectedSource] = useState(null); // { type: 'leftover_piece' | 'new_roll', item }

  // Optional confirmed scrap entries (recorded separately from reusable leftovers!)
  const [scrapEntries, setScrapEntries] = useState([]);

  // Pricing & payment
  const [pricingMethod, setPricingMethod] = useState('per_square_foot');
  const [overrideRate, setOverrideRate] = useState('');
  const [overrideTotal, setOverrideTotal] = useState('');
  const [initialPaymentAmt, setInitialPaymentAmt] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [paymentRef, setPaymentRef] = useState('');

  const [submitError, setSubmitError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [mats, quals, machs, custs, rules, settings] = await Promise.all([
          materialsApi.listMaterials({ active: 'true' }),
          materialsApi.listQualities({ active: 'true' }),
          machinesApi.list({ status: 'Active' }),
          hasPermission(PERMISSIONS.CUSTOMERS_VIEW)
            ? customersApi.list({ limit: 100 }).then((r) => r.items || [])
            : Promise.resolve([]),
          hasPermission(PERMISSIONS.PRICING_VIEW) ? pricingApi.list({ active: 'true' }) : Promise.resolve([]),
          hasPermission(PERMISSIONS.SETTINGS_VIEW) ? settingsApi.list() : Promise.resolve([]),
        ]);

        setMaterials(mats || []);
        setQualities(quals || []);
        setMachines(machs || []);
        setCustomers(custs || []);
        setPricingRules(rules || []);

        const modesSetting = (settings || []).find((s) => s.setting_key === 'printing_modes');
        if (Array.isArray(modesSetting?.setting_value) && modesSetting.setting_value.length) {
          setPrintingModes(modesSetting.setting_value);
          setPrintingMode(modesSetting.setting_value[0]);
        }
        const pmSetting = (settings || []).find((s) => s.setting_key === 'payment_methods');
        if (Array.isArray(pmSetting?.setting_value) && pmSetting.setting_value.length) {
          setPaymentMethods(pmSetting.setting_value);
          setPaymentMethod(pmSetting.setting_value[0]);
        }

        if (mats?.length) {
          setMaterialTypeId(getId(mats[0]));
          const qId = getId(mats[0].quality_category_id);
          if (qId) setQualityCategoryId(qId);
        }
      } catch (err) {
        toast.error(formatApiError(err));
      } finally {
        setLoadingRef(false);
      }
    })();
  }, [hasPermission, toast]);

  // Auto-sync quality category to material's configured default when material changes
  const handleMaterialChange = (id) => {
    setMaterialTypeId(id);
    setSearchResult(null);
    setSelectedSource(null);
    const mat = materials.find((m) => getId(m) === id);
    if (mat?.quality_category_id) {
      setQualityCategoryId(getId(mat.quality_category_id));
    }
  };

  const reqWidthIn = useMemo(() => toInches({ unit, ...widthDim }), [unit, widthDim]);
  const reqLengthIn = useMemo(() => toInches({ unit, ...lengthDim }), [unit, lengthDim]);
  const reqAreaSqFt = useMemo(() => calcAreaSqFt(reqWidthIn, reqLengthIn), [reqWidthIn, reqLengthIn]);
  const runningFeet = useMemo(() => inchesToFeet(reqLengthIn), [reqLengthIn]);

  // Filter machines to only compatible active machines (material + width)
  const compatibleMachines = useMemo(() => {
    return machines.filter((m) => {
      if (m.status !== 'Active') return false;
      const supportsMat = (m.supported_material_types || []).some((mt) => getId(mt) === materialTypeId);
      if (materialTypeId && !supportsMat) return false;
      const maxW = toNum(m.maximum_roll_width_in);
      const minJobDim = allowRotation ? Math.min(reqWidthIn, reqLengthIn) : reqWidthIn;
      if (reqWidthIn > 0 && minJobDim > maxW) return false;
      return true;
    });
  }, [machines, materialTypeId, reqWidthIn, reqLengthIn, allowRotation]);

  useEffect(() => {
    if (compatibleMachines.length > 0 && !compatibleMachines.some((m) => getId(m) === machineId)) {
      setMachineId(getId(compatibleMachines[0]));
    } else if (compatibleMachines.length === 0) {
      setMachineId('');
    }
  }, [compatibleMachines, machineId]);

  // Applicable pricing rule preview
  const activeRule = useMemo(() => {
    return pricingRules.find(
      (r) =>
        getId(r.material_type_id) === materialTypeId &&
        getId(r.quality_category_id) === qualityCategoryId &&
        r.pricing_method === pricingMethod &&
        r.active
    );
  }, [pricingRules, materialTypeId, qualityCategoryId, pricingMethod]);

  const estimatedTotal = useMemo(() => {
    if (canOverridePrice && overrideTotal !== '') return toNum(overrideTotal);
    const rate =
      canOverridePrice && overrideRate !== '' ? toNum(overrideRate) : toNum(activeRule?.rate, 0);
    if (pricingMethod === 'per_square_foot') return Math.round(reqAreaSqFt * rate * 100) / 100;
    if (pricingMethod === 'per_running_foot') return Math.round(runningFeet * rate * 100) / 100;
    return Math.round(rate * 100) / 100;
  }, [canOverridePrice, overrideTotal, overrideRate, activeRule, pricingMethod, reqAreaSqFt, runningFeet]);

  const handleSearchLeftovers = async () => {
    setSearchError('');
    setSubmitError(null);
    if (reqWidthIn <= 0 || reqLengthIn <= 0) {
      setSearchError('Please enter valid width and length.');
      return;
    }
    if (!materialTypeId || !qualityCategoryId) {
      setSearchError('Please select a material type and quality.');
      return;
    }

    setSearching(true);
    try {
      const payload = {
        material_type_id: materialTypeId,
        quality_category_id: qualityCategoryId,
        measurement_unit: unit,
        ...buildDimensionPayload('required_width', { unit, ...widthDim }),
        ...buildDimensionPayload('required_length', { unit, ...lengthDim }),
        allow_rotation: allowRotation,
        machine_id: machineId || null,
        cut_strategy: cutStrategy,
      };
      const res = await leftoversApi.search(payload);
      setSearchResult(res);

      // Auto-recommend leftover match FIRST; only suggest new roll if no leftover fits
      if (res.leftover_matches?.length > 0) {
        setSelectedSource({ type: 'leftover_piece', item: res.leftover_matches[0] });
      } else if (res.suggested_rolls?.length > 0) {
        setSelectedSource({ type: 'new_roll', item: res.suggested_rolls[0] });
      } else {
        setSelectedSource(null);
      }
    } catch (err) {
      setSearchError(formatApiError(err));
    } finally {
      setSearching(false);
    }
  };

  const addScrapRow = () => {
    setScrapEntries((prev) => [...prev, { width: '', length: '', reason: '' }]);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError(null);

    if (reqWidthIn <= 0 || reqLengthIn <= 0) {
      setSubmitError({ status: 422, message: 'Please enter valid width and length.' });
      return;
    }
    if (!machineId) {
      setSubmitError({ status: 422, message: 'No compatible active machine is selected for this material and width.' });
      return;
    }
    if (!selectedSource) {
      setSubmitError({ status: 422, message: 'Please search leftovers and select a leftover piece or roll first.' });
      return;
    }

    const body = {
      printing_date: printingDate,
      customer_id: customerId || null,
      customer_name: customerId ? undefined : customerName || 'Walk-in Customer',
      customer_phone: customerPhone || '',
      job_description: jobDescription,
      measurement_unit: unit,
      ...buildDimensionPayload('required_width', { unit, ...widthDim }),
      ...buildDimensionPayload('required_length', { unit, ...lengthDim }),
      material_type_id: materialTypeId,
      quality_category_id: qualityCategoryId,
      printing_mode: printingMode,
      machine_id: machineId,
      material_source_type: selectedSource.type,
      source_roll_id: selectedSource.type === 'new_roll' ? selectedSource.item.id : null,
      source_piece_id: selectedSource.type === 'leftover_piece' ? selectedSource.item.id : null,
      allow_rotation: allowRotation,
      rotated: Boolean(selectedSource.item.rotated),
      cut_strategy: cutStrategy,
      pricing_method: pricingMethod,
      notes,
    };

    if (canOverridePrice && overrideRate !== '') body.rate = Number(overrideRate);
    if (canOverridePrice && overrideTotal !== '') body.total_amount = Number(overrideTotal);

    const validScrap = scrapEntries
      .filter((s) => Number(s.width) > 0 && Number(s.length) > 0)
      .map((s) => ({
        width: Number(s.width),
        length: Number(s.length),
        measurement_unit: unit === 'mixed' ? 'feet' : unit,
        reason: s.reason || 'Unusable cut scrap',
      }));
    if (validScrap.length > 0) body.confirmed_scrap = validScrap;

    if (initialPaymentAmt !== '' && Number(initialPaymentAmt) > 0) {
      body.initial_payment = {
        amount: Number(initialPaymentAmt),
        payment_method: paymentMethod,
        transaction_reference: paymentRef,
      };
    }

    setSubmitting(true);
    try {
      const result = await printingApi.create(body);
      const code = result.printing_record?.printing_code;
      const leftoverCount = result.created_leftovers?.length || 0;
      toast.success(
        `Saved ${code}! ${leftoverCount > 0 ? `Created ${leftoverCount} reusable leftover piece(s).` : 'Exact cut — no leftovers.'}`
      );
      navigate('/printing-records');
    } catch (err) {
      setSubmitError({ status: err.status, message: formatApiError(err) });
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingRef) return <PageLoader label="Loading materials, machines & pricing..." />;

  const preview = selectedSource?.item?.cut_preview;
  const sourceWIn =
    selectedSource?.type === 'new_roll'
      ? selectedSource.item.width?.inches
      : selectedSource?.item?.width?.inches;
  const sourceLIn =
    selectedSource?.type === 'new_roll'
      ? preview?.feed_length_in
      : selectedSource?.item?.length?.inches;

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Add Printing Job</h1>
        <p className="text-sm text-slate-500">
          Enter dimensions, check reusable leftover flex first, confirm the rectangular cut layout, and save atomically.
        </p>
      </div>

      {submitError && (
        <AlertBanner
          type={submitError.status === 409 ? 'warning' : 'error'}
          title={
            submitError.status === 409
              ? 'Stock Conflict (409)'
              : submitError.status === 403
              ? 'Permission Denied (403)'
              : 'Validation Error'
          }
        >
          {submitError.message}
        </AlertBanner>
      )}

      {/* Step 1: Dimensions, Material, Quality, Printing Mode & Machine */}
      <Card>
        <CardHeader title="1. Job Requirement & Compatibility" subtitle="Material type is kept strictly separate from printing mode" />
        <CardBody className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="form-label">Measurement Unit</label>
              <select
                value={unit}
                onChange={(e) => {
                  setUnit(e.target.value);
                  setSearchResult(null);
                  setSelectedSource(null);
                }}
                className="form-input"
                aria-label="Measurement unit"
              >
                <option value="feet">Feet</option>
                <option value="inches">Inches</option>
                <option value="mixed">Mixed (ft + in)</option>
              </select>
            </div>
            <DimensionInput
              label="Required Width"
              unit={unit}
              value={widthDim.value}
              feet={widthDim.feet}
              inches={widthDim.inches}
              onChange={(next) => { setWidthDim((p) => ({ ...p, ...next })); setSearchResult(null); }}
              idPrefix="job-width"
              required
            />
            <DimensionInput
              label="Required Length"
              unit={unit}
              value={lengthDim.value}
              feet={lengthDim.feet}
              inches={lengthDim.inches}
              onChange={(next) => { setLengthDim((p) => ({ ...p, ...next })); setSearchResult(null); }}
              idPrefix="job-length"
              required
            />
            <div className="flex flex-col justify-center rounded-lg bg-blue-50 border border-blue-100 px-3 py-2 text-xs">
              <span className="text-blue-700 font-medium">Calculated Area</span>
              <span className="text-lg font-bold text-blue-900">{reqAreaSqFt} sq ft</span>
              <span className="text-blue-700/80">Length: {runningFeet} running ft</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="form-label">Material Type *</label>
              <select
                value={materialTypeId}
                onChange={(e) => handleMaterialChange(e.target.value)}
                className="form-input"
                required
              >
                {materials.map((m) => (
                  <option key={getId(m)} value={getId(m)}>{m.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="form-label">Quality Category *</label>
              <select
                value={qualityCategoryId}
                onChange={(e) => { setQualityCategoryId(e.target.value); setSearchResult(null); }}
                className="form-input"
                required
              >
                {qualities.map((q) => (
                  <option key={getId(q)} value={getId(q)}>{q.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="form-label">Printing Mode</label>
              <select value={printingMode} onChange={(e) => setPrintingMode(e.target.value)} className="form-input">
                {printingModes.map((mode) => (
                  <option key={mode} value={mode}>{mode}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="form-label">Compatible Machine *</label>
              <select value={machineId} onChange={(e) => setMachineId(e.target.value)} className="form-input" required>
                {compatibleMachines.length === 0 ? (
                  <option value="">No compatible active machine</option>
                ) : (
                  compatibleMachines.map((m) => (
                    <option key={getId(m)} value={getId(m)}>
                      {m.machine_code} — {m.machine_name} (max {inchesToFeet(m.maximum_roll_width_in)} ft)
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-4 text-sm">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowRotation}
                  onChange={(e) => { setAllowRotation(e.target.checked); setSearchResult(null); }}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Allow rotation when fitting</span>
              </label>
              <div className="inline-flex items-center gap-2">
                <span className="text-slate-600 text-xs">Cut split:</span>
                <select
                  value={cutStrategy}
                  onChange={(e) => setCutStrategy(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2 py-1 text-xs"
                >
                  <option value="vertical">Vertical (full-length strip)</option>
                  <option value="horizontal">Horizontal (full-width strip)</option>
                </select>
              </div>
            </div>

            <Button type="button" onClick={handleSearchLeftovers} loading={searching}>
              <Search className="h-4 w-4" /> Search Leftover Pieces First
            </Button>
          </div>
          {searchError && <AlertBanner type="error">{searchError}</AlertBanner>}
        </CardBody>
      </Card>

      {/* Step 2: Leftover-First Results & New Roll Fallback */}
      {searchResult && (
        <Card>
          <CardHeader
            title="2. Select Material Source (Leftover-First)"
            subtitle={
              searchResult.has_leftover_matches
                ? `${searchResult.leftover_matches.length} reusable leftover match(es) found — reuse before opening a new roll`
                : searchResult.message || 'No matching leftover piece is available.'
            }
          />
          <CardBody className="space-y-5">
            {/* Leftover Matches */}
            <div>
              <h4 className="text-sm font-semibold text-green-800 flex items-center gap-1.5 mb-2">
                <Scissors className="h-4 w-4" /> Matching Reusable Leftover Pieces
              </h4>
              {searchResult.leftover_matches.length === 0 ? (
                <AlertBanner type="warning">
                  {searchResult.message || 'No matching leftover piece is available.'} Select a compatible new roll below.
                </AlertBanner>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {searchResult.leftover_matches.map((piece) => {
                    const isSelected =
                      selectedSource?.type === 'leftover_piece' && selectedSource.item.id === piece.id;
                    return (
                      <button
                        type="button"
                        key={piece.id}
                        onClick={() => setSelectedSource({ type: 'leftover_piece', item: piece })}
                        className={`text-left rounded-xl border p-3.5 transition-all ${
                          isSelected
                            ? 'border-blue-600 bg-blue-50/50 ring-2 ring-blue-600/20'
                            : 'border-slate-200 bg-white hover:border-green-400'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold text-slate-900">{piece.piece_code}</p>
                            <p className="text-xs text-slate-600">
                              {formatDimPair(piece.width.inches, piece.length.inches, unit)} ({piece.area_sqft} sq ft)
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              Roll: {piece.original_roll_code || '—'} {piece.storage_location ? `· Loc: ${piece.storage_location}` : ''}
                            </p>
                          </div>
                          <div className="flex flex-col items-end gap-1">
                            <Badge variant={piece.match_type}>
                              {piece.match_type.replace('_', ' ')}
                            </Badge>
                            {piece.rotated && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-orange-700">
                                <RotateCw className="h-3 w-3" /> rotated
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* New Roll Fallback */}
            <div>
              <h4 className="text-sm font-semibold text-slate-700 flex items-center gap-1.5 mb-2">
                <Cylinder className="h-4 w-4" /> Compatible Active New Rolls (Fallback)
              </h4>
              {searchResult.suggested_rolls.length === 0 ? (
                <p className="text-xs text-slate-500">No compatible active rolls have enough material.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {searchResult.suggested_rolls.map((roll) => {
                    const isSelected =
                      selectedSource?.type === 'new_roll' && selectedSource.item.id === roll.id;
                    return (
                      <button
                        type="button"
                        key={roll.id}
                        onClick={() => setSelectedSource({ type: 'new_roll', item: roll })}
                        className={`text-left rounded-xl border p-3.5 transition-all ${
                          isSelected
                            ? 'border-blue-600 bg-blue-50/50 ring-2 ring-blue-600/20'
                            : 'border-slate-200 bg-white hover:border-blue-300'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold text-slate-900">{roll.roll_code} — {roll.roll_name}</p>
                            <p className="text-xs text-slate-600">
                              Width: {roll.width.formatted} · Remaining: {roll.remaining_length.formatted}
                            </p>
                          </div>
                          {isSelected && <CheckCircle2 className="h-5 w-5 text-blue-600 shrink-0" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Rectangular Cut Layout Preview */}
            {selectedSource && preview && (
              <div className="pt-2 space-y-3">
                <CutLayoutPreview
                  sourceWidthIn={sourceWIn}
                  sourceLengthIn={sourceLIn}
                  printedWidthIn={preview.printed_width_in}
                  printedLengthIn={preview.printed_length_in}
                  remainders={preview.remainders || []}
                  scrapEntries={scrapEntries
                    .filter((s) => Number(s.width) > 0 && Number(s.length) > 0)
                    .map((s) => ({
                      width_in: toInches({ value: s.width, unit: unit === 'mixed' ? 'feet' : unit }),
                      length_in: toInches({ value: s.length, unit: unit === 'mixed' ? 'feet' : unit }),
                    }))}
                  rotated={Boolean(selectedSource.item.rotated)}
                  sourceLabel={
                    selectedSource.type === 'leftover_piece'
                      ? `Leftover Piece ${selectedSource.item.piece_code}`
                      : `New Roll ${selectedSource.item.roll_code} (feed strip)`
                  }
                  unit={unit}
                  cutStrategy={cutStrategy}
                />

                {/* Separate Scrap Recording */}
                <div className="rounded-lg border border-red-100 bg-red-50/40 p-3">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-red-800">
                      Record Unusable Scrap Separately (Optional)
                    </span>
                    <button
                      type="button"
                      onClick={addScrapRow}
                      className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add scrap piece
                    </button>
                  </div>
                  {scrapEntries.map((sc, idx) => (
                    <div key={idx} className="grid grid-cols-1 sm:grid-cols-4 gap-2 mb-2">
                      <input
                        type="number"
                        min="0"
                        step="any"
                        placeholder={`Width (${unit === 'inches' ? 'in' : 'ft'})`}
                        value={sc.width}
                        onChange={(e) =>
                          setScrapEntries((p) => p.map((item, i) => (i === idx ? { ...item, width: e.target.value } : item)))
                        }
                        className="form-input text-xs"
                      />
                      <input
                        type="number"
                        min="0"
                        step="any"
                        placeholder={`Length (${unit === 'inches' ? 'in' : 'ft'})`}
                        value={sc.length}
                        onChange={(e) =>
                          setScrapEntries((p) => p.map((item, i) => (i === idx ? { ...item, length: e.target.value } : item)))
                        }
                        className="form-input text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Reason (edge tear, etc.)"
                        value={sc.reason}
                        onChange={(e) =>
                          setScrapEntries((p) => p.map((item, i) => (i === idx ? { ...item, reason: e.target.value } : item)))
                        }
                        className="form-input text-xs"
                      />
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setScrapEntries((p) => p.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-600" /> Remove
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {/* Step 3: Customer, Pricing & Initial/Partial Payment */}
      <Card>
        <CardHeader title="3. Customer, INR Pricing & Payment" />
        <CardBody className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="form-label">Printing Date *</label>
              <input type="date" value={printingDate} onChange={(e) => setPrintingDate(e.target.value)} className="form-input" required />
            </div>
            <div>
              <label className="form-label">Saved Customer</label>
              <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className="form-input">
                <option value="">Walk-in / Custom</option>
                {customers.map((c) => (
                  <option key={getId(c)} value={getId(c)}>{c.customer_name} {c.phone ? `(${c.phone})` : ''}</option>
                ))}
              </select>
            </div>
            {!customerId && (
              <>
                <div>
                  <label className="form-label">Customer Name</label>
                  <input type="text" value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Ravi" className="form-input" />
                </div>
                <div>
                  <label className="form-label">Customer Phone</label>
                  <input type="text" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="Optional" className="form-input" />
                </div>
              </>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-slate-100">
            <div>
              <label className="form-label">Pricing Method</label>
              <select value={pricingMethod} onChange={(e) => setPricingMethod(e.target.value)} className="form-input">
                <option value="per_square_foot">Per square foot</option>
                <option value="per_running_foot">Per running foot</option>
                <option value="fixed">Fixed price per job</option>
                {canOverridePrice && <option value="custom">Custom job price</option>}
              </select>
            </div>

            <div>
              <label className="form-label">
                Rate (INR) {!canOverridePrice && <span className="text-[11px] text-slate-400">(locked)</span>}
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                disabled={!canOverridePrice}
                value={canOverridePrice ? overrideRate : activeRule?.rate ?? ''}
                placeholder={activeRule ? `${activeRule.rate} (rule)` : 'Rule rate'}
                onChange={(e) => setOverrideRate(e.target.value)}
                className="form-input"
              />
            </div>

            <div>
              <label className="form-label">
                Total Amount (INR) {!canOverridePrice && <span className="text-[11px] text-slate-400">(auto)</span>}
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                disabled={!canOverridePrice}
                value={canOverridePrice ? overrideTotal : estimatedTotal}
                placeholder={String(estimatedTotal)}
                onChange={(e) => setOverrideTotal(e.target.value)}
                className="form-input font-semibold"
              />
              <p className="text-[11px] text-slate-500 mt-1">Estimated: {formatINR(estimatedTotal)}</p>
            </div>

            <div>
              <label className="form-label">Initial / Partial Payment (INR)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={initialPaymentAmt}
                onChange={(e) => setInitialPaymentAmt(e.target.value)}
                placeholder="0.00 (Pending)"
                className="form-input"
              />
            </div>
          </div>

          {Number(initialPaymentAmt) > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="form-label">Payment Method</label>
                <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="form-input">
                  {paymentMethods.map((pm) => (
                    <option key={pm} value={pm}>{pm}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="form-label">Transaction Reference</label>
                <input type="text" value={paymentRef} onChange={(e) => setPaymentRef(e.target.value)} placeholder="UPI ref / Receipt #" className="form-input" />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="form-label">Job Description</label>
              <input type="text" value={jobDescription} onChange={(e) => setJobDescription(e.target.value)} placeholder="Birthday banner" className="form-input" />
            </div>
            <div>
              <label className="form-label">Notes</label>
              <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Additional instructions" className="form-input" />
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-100">
            <Button variant="secondary" onClick={() => navigate('/printing-records')}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting} disabled={!selectedSource}>
              Confirm Cut &amp; Save Printing Job
            </Button>
          </div>
        </CardBody>
      </Card>
    </form>
  );
}
