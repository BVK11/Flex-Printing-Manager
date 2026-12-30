import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Info, Plus, Trash2 } from 'lucide-react';
import { ordersApi } from '../api/services';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Card, CardBody } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { AlertBanner } from '../components/ui/Feedback';
import { formatINR, formatApiError, toInputDate } from '../utils/format';

function parseReferenceSqFt(sizeText) {
  const m = String(sizeText || '').match(/(\d+(?:\.\d+)?)\s*[xX×*]\s*(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const area = Number(m[1]) * Number(m[2]);
  return Number.isFinite(area) && area > 0 ? area : null;
}

const DEFAULT_ROLL_OPTIONS = ['White Roll (Normal)', 'Black Roll (Premium)'];

/**
 * Simple 1-screen "New Order / Billing" form replacing the paper register book.
 * Honors Admin-configured labels, visibility, dropdown options (e.g. White/Black Roll),
 * required flags, and custom fields added by Admin without code changes.
 */
export function SimpleOrderPage() {
  const { modules, orderFields } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const refRate = Number(modules?.reference_rate_per_sqft ?? 10);

  const fieldMeta = useMemo(() => {
    const map = {};
    (orderFields || []).forEach((f) => { map[f.key] = f; });
    return (key, defaultLabel, defaults = {}) => ({
      label: map[key]?.label || defaultLabel,
      show: map[key] ? map[key].show_in_form !== false : true,
      required: map[key]?.required ?? defaults.required ?? false,
      placeholder: map[key]?.placeholder ?? defaults.placeholder ?? '',
      options:
        Array.isArray(map[key]?.options) && map[key].options.length > 0
          ? map[key].options
          : defaults.options || [],
    });
  }, [orderFields]);

  const customFormFields = useMemo(
    () => (orderFields || []).filter((f) => f.is_custom && f.show_in_form !== false),
    [orderFields]
  );

  const fCustName = fieldMeta('customer_name', 'Customer Name', { required: true, placeholder: 'e.g. Ramesh Kumar' });
  const fPhone = fieldMeta('customer_phone', 'Phone Number', { placeholder: 'e.g. 9876543210' });
  const fNote = fieldMeta('job_note', 'Banner / Job Note', { placeholder: 'e.g. Birthday banner, Shop board' });
  const fRoll = fieldMeta('roll_type', 'Roll Type', { options: DEFAULT_ROLL_OPTIONS });
  const fSize = fieldMeta('size_display', 'Size (Optional, e.g. 10x10 ft)', { placeholder: 'e.g. 10x10 ft' });
  const fDate = fieldMeta('order_date', 'Order Date');
  const fDue = fieldMeta('due_date', 'Follow-up / Due Date (Optional)');
  const fTotal = fieldMeta('total_amount', 'Total Amount (₹)', { required: true, placeholder: 'e.g. 400' });
  const fAdv = fieldMeta('amount_paid', 'Advance Paid (₹)', { placeholder: '0' });
  const fBal = fieldMeta('pending_amount', 'Balance / Remaining Amount');

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [jobNote, setJobNote] = useState('');
  const [rollType, setRollType] = useState(fRoll.options[0] || 'White Roll (Normal)');
  const [sizeText, setSizeText] = useState('');
  const [multiMode, setMultiMode] = useState(false);
  const [banners, setBanners] = useState([{ size_text: '', qty: '1', note: '' }]);
  const [orderDate, setOrderDate] = useState(toInputDate());
  const [dueDate, setDueDate] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [advancePaid, setAdvancePaid] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [customValues, setCustomValues] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const totalNum = Number(totalAmount || 0);
  const advanceNum = Number(advancePaid || 0);
  const balanceDue = Math.max(0, Math.round((totalNum - advanceNum) * 100) / 100);
  const statusPreview =
    totalNum > 0 && advanceNum >= totalNum
      ? 'Paid'
      : advanceNum > 0
      ? 'Partially Paid'
      : 'Pending';

  const parsedArea = useMemo(() => {
    if (multiMode) {
      let sum = 0;
      for (const b of banners) {
        const a = parseReferenceSqFt(b.size_text);
        if (a) sum += a * Math.max(1, Number(b.qty || 1));
      }
      return sum > 0 ? Math.round(sum * 100) / 100 : null;
    }
    return parseReferenceSqFt(sizeText);
  }, [multiMode, banners, sizeText]);
  const refEstimate = parsedArea ? Math.round(parsedArea * refRate) : null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!customerName.trim()) {
      setError('Please enter Customer Name.');
      return;
    }
    if (totalAmount === '' || Number(totalAmount) < 0) {
      setError('Please enter a valid Total Amount.');
      return;
    }
    if (advanceNum > totalNum) {
      setError(`Advance paid (${formatINR(advanceNum)}) cannot be greater than Total Amount (${formatINR(totalNum)}).`);
      return;
    }

    const cleanedBanners = multiMode
      ? banners
          .map((b) => ({
            size_text: String(b.size_text || '').trim(),
            qty: Math.max(1, parseInt(b.qty || 1, 10) || 1),
            roll_type: rollType,
            note: String(b.note || '').trim(),
          }))
          .filter((b) => b.size_text || b.note)
      : [];

    setSaving(true);
    try {
      const order = await ordersApi.create({
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        job_note: jobNote.trim(),
        roll_type: rollType,
        size_text: multiMode ? '' : sizeText.trim(),
        ...(cleanedBanners.length > 0 ? { banners: cleanedBanners } : {}),
        order_date: orderDate,
        due_date: dueDate || null,
        total_amount: totalNum,
        advance_paid: advanceNum,
        payment_method: paymentMethod,
        custom_fields: customValues,
      });
      toast.success(
        `Saved ${order.order_code} for ${order.customer_name}. Balance Due: ${formatINR(order.pending_amount)}`
      );
      navigate('/dues');
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">New Order / Billing</h1>
        <p className="text-sm text-slate-500">Quick 1-screen entry. Select roll type, enter agreed total &amp; advance paid.</p>
      </div>

      <Card>
        <CardBody>
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && <AlertBanner type="error">{error}</AlertBanner>}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {fCustName.show && (
                <div>
                  <label htmlFor="so-name" className="form-label">{fCustName.label} *</label>
                  <input
                    id="so-name"
                    type="text"
                    required
                    className="form-input text-base py-2.5"
                    placeholder={fCustName.placeholder}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                  />
                </div>
              )}
              {fPhone.show && (
                <div>
                  <label htmlFor="so-phone" className="form-label">
                    {fPhone.label} {fPhone.required && '*'}
                  </label>
                  <input
                    id="so-phone"
                    type="tel"
                    required={fPhone.required}
                    className="form-input text-base py-2.5"
                    placeholder={fPhone.placeholder}
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {fNote.show && (
                <div>
                  <label htmlFor="so-note" className="form-label">
                    {fNote.label} {fNote.required && '*'}
                  </label>
                  <input
                    id="so-note"
                    type="text"
                    required={fNote.required}
                    className="form-input text-base py-2.5"
                    placeholder={fNote.placeholder}
                    value={jobNote}
                    onChange={(e) => setJobNote(e.target.value)}
                  />
                </div>
              )}

              {fRoll.show && (
                <div>
                  <label htmlFor="so-roll" className="form-label">
                    {fRoll.label} {fRoll.required && '*'}
                  </label>
                  <select
                    id="so-roll"
                    required={fRoll.required}
                    className="form-input text-base py-2.5"
                    value={rollType}
                    onChange={(e) => setRollType(e.target.value)}
                  >
                    {fRoll.options.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={multiMode}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setMultiMode(next);
                      if (next && banners.length === 1 && !banners[0].size_text && sizeText) {
                        setBanners([{ size_text: sizeText, qty: '1', note: '' }]);
                      }
                    }}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Multiple Banners (add multiple sizes under one total amount)</span>
                </label>
                {multiMode && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setBanners((prev) => [...prev, { size_text: '', qty: '1', note: '' }])}
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Banner
                  </Button>
                )}
              </div>

              {multiMode ? (
                <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-3 space-y-2">
                  {banners.map((b, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                      <div className="col-span-5">
                        <input
                          type="text"
                          className="form-input text-sm"
                          placeholder={`Banner #${idx + 1} size (e.g. 10x4 ft)`}
                          aria-label={`Banner ${idx + 1} size`}
                          value={b.size_text}
                          onChange={(e) =>
                            setBanners((prev) => prev.map((row, i) => (i === idx ? { ...row, size_text: e.target.value } : row)))
                          }
                        />
                      </div>
                      <div className="col-span-2">
                        <input
                          type="number"
                          min="1"
                          className="form-input text-sm"
                          placeholder="Qty"
                          aria-label={`Banner ${idx + 1} qty`}
                          value={b.qty}
                          onChange={(e) =>
                            setBanners((prev) => prev.map((row, i) => (i === idx ? { ...row, qty: e.target.value } : row)))
                          }
                        />
                      </div>
                      <div className="col-span-4">
                        <input
                          type="text"
                          className="form-input text-sm"
                          placeholder="Note (optional)"
                          value={b.note}
                          onChange={(e) =>
                            setBanners((prev) => prev.map((row, i) => (i === idx ? { ...row, note: e.target.value } : row)))
                          }
                        />
                      </div>
                      <div className="col-span-1 flex justify-center">
                        <button
                          type="button"
                          disabled={banners.length === 1}
                          onClick={() => setBanners((prev) => prev.filter((_, i) => i !== idx))}
                          className="rounded p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-30"
                          aria-label={`Remove banner ${idx + 1}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                  <p className="text-[11px] text-slate-600">
                    All banner sizes are saved neatly in one single column — Total Amount below stays one combined bill.
                  </p>
                </div>
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {fSize.show && !multiMode && (
                  <div>
                    <label htmlFor="so-size" className="form-label">
                      {fSize.label} {fSize.required && '*'}
                    </label>
                    <input
                      id="so-size"
                      type="text"
                      required={fSize.required}
                      className="form-input"
                      placeholder={fSize.placeholder}
                      value={sizeText}
                      onChange={(e) => setSizeText(e.target.value)}
                    />
                  </div>
                )}
                {fDate.show && (
                  <div>
                    <label htmlFor="so-date" className="form-label">{fDate.label}</label>
                    <input id="so-date" type="date" className="form-input" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} />
                  </div>
                )}
                {fDue.show && (
                  <div>
                    <label htmlFor="so-due" className="form-label">{fDue.label}</label>
                    <input id="so-due" type="date" className="form-input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                  </div>
                )}
              </div>
            </div>

            {/* Admin-added custom fields */}
            {customFormFields.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1 border-t border-slate-100">
                {customFormFields.map((cf) => (
                  <div key={cf.key}>
                    <label htmlFor={`so-cf-${cf.key}`} className="form-label">
                      {cf.label} {cf.required && '*'}
                    </label>
                    {cf.type === 'select' ? (
                      <select
                        id={`so-cf-${cf.key}`}
                        required={cf.required}
                        className="form-input"
                        value={customValues[cf.key] || ''}
                        onChange={(e) => setCustomValues((p) => ({ ...p, [cf.key]: e.target.value }))}
                      >
                        <option value="">Select...</option>
                        {(cf.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                    ) : (
                      <input
                        id={`so-cf-${cf.key}`}
                        type={cf.type || 'text'}
                        required={cf.required}
                        placeholder={cf.placeholder || ''}
                        className="form-input"
                        value={customValues[cf.key] || ''}
                        onChange={(e) => setCustomValues((p) => ({ ...p, [cf.key]: e.target.value }))}
                      />
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Non-blocking Reference Rate Hint */}
            <div className="flex items-start gap-2 rounded-lg bg-blue-50 border border-blue-100 px-3.5 py-2.5 text-xs text-blue-900">
              <Info className="h-4 w-4 shrink-0 mt-0.5 text-blue-600" />
              <div>
                <strong>Reference: e.g. ₹{refRate}/sq.ft</strong>
                {refEstimate !== null ? (
                  <span> · {parsedArea} sq.ft ≈ <strong>{formatINR(refEstimate)}</strong> (hint only — enter any agreed total freely, e.g. ₹400 or ₹1,500).</span>
                ) : (
                  <span> (hint only — you can freely type any negotiated Total Amount below).</span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
              <div>
                <label htmlFor="so-total" className="form-label">{fTotal.label} *</label>
                <input
                  id="so-total"
                  type="number"
                  min="0"
                  step="any"
                  required
                  className="form-input text-lg font-bold py-2.5"
                  placeholder={fTotal.placeholder}
                  value={totalAmount}
                  onChange={(e) => setTotalAmount(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="so-advance" className="form-label">{fAdv.label}</label>
                <input
                  id="so-advance"
                  type="number"
                  min="0"
                  step="any"
                  className="form-input text-lg font-semibold py-2.5"
                  placeholder={fAdv.placeholder}
                  value={advancePaid}
                  onChange={(e) => setAdvancePaid(e.target.value)}
                />
              </div>
              <div>
                <label className="form-label">Payment Method</label>
                <select className="form-input py-3" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Bank transfer">Bank transfer</option>
                </select>
              </div>
            </div>

            <div className="rounded-xl border-2 border-slate-200 bg-slate-50 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">{fBal.label}</p>
                <p className={`text-2xl font-bold ${balanceDue > 0 ? 'text-orange-600' : 'text-green-700'}`}>
                  {formatINR(balanceDue)}
                </p>
              </div>
              <Badge variant={statusPreview} className="text-sm px-3 py-1">{statusPreview}</Badge>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => navigate('/dues')}>View Dues Ledger</Button>
              <Button type="submit" size="lg" loading={saving}>
                <CheckCircle2 className="h-4 w-4" /> Save Order
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
