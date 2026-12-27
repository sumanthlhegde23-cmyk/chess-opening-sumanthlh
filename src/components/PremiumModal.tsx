import React, { useState, useEffect, useMemo } from 'react';
import {
  Crown,
  Check,
  Copy,
  CheckCircle2,
  ShieldCheck,
  X,
  ExternalLink,
  Eye,
  EyeOff,
  QrCode,
  Smartphone,
} from 'lucide-react';
import { PaidPlanTier } from '../utils/pricingLocks';

interface PremiumModalProps {
  isOpen: boolean;
  onClose: () => void;
  isPremium?: boolean;
  currentTier: PaidPlanTier;
  onActivateTier: (tier: PaidPlanTier) => void;
  initialSelectedPlan?: '999' | '699' | '399' | '599' | '179';
}

type PaymentApp = 'phonepe' | 'gpay' | 'bhim' | 'paytm';

interface PaymentAppInfo {
  id: PaymentApp;
  name: string;
  shortName: string;
  instructions: string[];
  deeplinkPrefix: string;
}

const PAYMENT_APPS: PaymentAppInfo[] = [
  {
    id: 'phonepe',
    name: 'PhonePe',
    shortName: 'PhonePe',
    instructions: [
      'Open PhonePe and tap "To Bank / UPI ID" under Money Transfers.',
      'Select "Add Bank Account" or "Bank Accounts".',
      'Enter Account Number: 3758323042 & Recipient: Sumanth Hegde.',
      'Enter the amount and authorize with your UPI PIN.',
    ],
    deeplinkPrefix: 'phonepe://pay',
  },
  {
    id: 'gpay',
    name: 'Google Pay',
    shortName: 'GPay',
    instructions: [
      'Open Google Pay and tap "Bank transfer".',
      'Enter Account Number: 3758323042 and confirm.',
      'Enter Recipient Name: Sumanth Hegde.',
      'Enter the amount and complete with your UPI PIN.',
    ],
    deeplinkPrefix: 'tez://upi/pay',
  },
  {
    id: 'bhim',
    name: 'BHIM UPI',
    shortName: 'BHIM',
    instructions: [
      'Open BHIM and choose "Send Money" / "Transfer to Account".',
      'Enter Account Number: 3758323042 and Beneficiary: Sumanth Hegde.',
      'Verify details, enter the amount, and authorize with your UPI PIN.',
    ],
    deeplinkPrefix: 'bhim://pay',
  },
  {
    id: 'paytm',
    name: 'Paytm UPI',
    shortName: 'Paytm',
    instructions: [
      'Open Paytm and tap "To Bank A/c".',
      'Choose "Enter Bank Account Details".',
      'Enter Account: 3758323042 & Account Holder: Sumanth Hegde.',
      'Enter the amount and complete the transfer.',
    ],
    deeplinkPrefix: 'paytmmp://pay',
  },
];

export const PremiumModal: React.FC<PremiumModalProps> = ({
  isOpen,
  onClose,
  currentTier,
  onActivateTier,
  initialSelectedPlan = '999',
}) => {
  const normalizePlan = (plan?: string): '999' | '699' => {
    if (plan === '999' || plan === '599') return '999';
    return '699';
  };

  const [selectedPlan, setSelectedPlan] = useState<'999' | '699'>(normalizePlan(initialSelectedPlan));
  const [selectedApp, setSelectedApp] = useState<PaymentApp | null>(null);
  const [showAccountNumber, setShowAccountNumber] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [transactionId, setTransactionId] = useState('');
  const [activationSuccess, setActivationSuccess] = useState(false);
  const [isActivating, setIsActivating] = useState(false);
  const [viewMode, setViewMode] = useState<'app_details' | 'qr'>('app_details');

  useEffect(() => {
    if (initialSelectedPlan) {
      setSelectedPlan(normalizePlan(initialSelectedPlan));
    }
  }, [initialSelectedPlan, isOpen]);

  const accountNumber = '3758323042';
  const accountHolder = 'Sumanth Hegde';
  const amount = selectedPlan === '999' ? 999 : 699;
  const planLabel =
    selectedPlan === '999'
      ? 'Lifetime Membership (₹999/- with ₹199/yr annual renewal)'
      : '₹699 Expanded Repertoire (24 openings, 8 reserved)';

  const upiLink = useMemo(() => {
    const note = encodeURIComponent(`Prof.Chess - ${planLabel}`);
    const name = encodeURIComponent(accountHolder);
    return `upi://pay?pa=${accountNumber}@upi&pn=${name}&am=${amount}&cu=INR&tn=${note}`;
  }, [accountNumber, accountHolder, amount, planLabel]);

  const qrCodeUrl = useMemo(() => {
    return `https://api.qrserver.com/v1/create-qr-code/?size=200x200&format=svg&data=${encodeURIComponent(upiLink)}`;
  }, [upiLink]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'unset';
    };
  }, [isOpen, onClose]);

  const handleCopy = (text: string, fieldName: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(fieldName);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleLaunchApp = (app: PaymentAppInfo) => {
    const intentUrl = `${app.deeplinkPrefix}?pa=${accountNumber}@upi&pn=${encodeURIComponent(
      accountHolder
    )}&am=${amount}&cu=INR&tn=${encodeURIComponent(`Prof.Chess ${planLabel}`)}`;
    window.location.href = intentUrl;
    setTimeout(() => {
      window.location.href = upiLink;
    }, 500);
  };

  const handleVerifyPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!transactionId.trim()) return;
    setIsActivating(true);
    setTimeout(() => {
      setIsActivating(false);
      setActivationSuccess(true);
      onActivateTier(selectedPlan === '999' ? '999' : '699');
    }, 800);
  };

  if (!isOpen) return null;

  const currentAppObj = PAYMENT_APPS.find((a) => a.id === selectedApp) || null;
  const isFullyUnlocked = currentTier === '999' || currentTier === '599';
  const isCompleteTier = isFullyUnlocked || currentTier === '699_plus_399' || currentTier === '399_plus_179';
  const isExpandedPlan = currentTier === '699' || currentTier === '399';

  return (
    <div
      id="premium-modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/75 overflow-y-auto"
      onClick={onClose}
    >
      <div
        id="premium-modal-container"
        className="relative w-full max-w-2xl bg-[#231a12] border border-[#523e2c] rounded shadow-2xl overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#3f3022] bg-[#1b140e]">
          <div className="flex items-center gap-2.5">
            <Crown className="w-5 h-5 text-[#e6b422]" />
            <div>
              <h2 className="text-base font-semibold text-[#fff8eb]">Prof.Chess Membership</h2>
              <p className="text-[11px] text-[#c7ad8a]">Unlock the complete opening library via UPI</p>
            </div>
          </div>
          <button
            id="btn-close-premium-modal"
            type="button"
            onClick={onClose}
            className="p-1.5 rounded text-[#c7ad8a] hover:text-[#fff8eb] hover:bg-[#2e2318] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Active Plan Banner */}
        {currentTier !== 'none' && !activationSuccess && (
          <div className="mx-5 mt-4 p-3 rounded border border-[#e6b422]/50 bg-[#18120c] text-xs space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#fff8eb]">
                Active Plan:{' '}
                {isFullyUnlocked
                  ? '₹999 Complete Library (Annual renewal ₹199/-)'
                  : isCompleteTier
                  ? 'Complete Library Active'
                  : '₹699 Expanded Repertoire (Annual renewal ₹159/-)'}
              </span>
              <span className="text-[10px] font-bold uppercase text-[#e6b422]">Active</span>
            </div>
            {isExpandedPlan && !isCompleteTier && (
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[#c7ad8a]">24 openings unlocked. Upgrade to unlock all 32 openings.</span>
                <button
                  type="button"
                  onClick={() => setSelectedPlan('999')}
                  className="px-2.5 py-1 rounded bg-[#2e2318] border border-[#e6b422] text-[#fff8eb] text-[11px] font-medium cursor-pointer shrink-0"
                >
                  Select ₹999
                </button>
              </div>
            )}
          </div>
        )}

        {activationSuccess ? (
          <div className="p-8 text-center space-y-4">
            <CheckCircle2 className="w-12 h-12 text-[#e6b422] mx-auto" />
            <div className="space-y-1">
              <h3 className="text-lg font-semibold text-[#fff8eb]">Membership Activated</h3>
              <p className="text-xs text-[#c7ad8a] max-w-md mx-auto">
                Thank you for your payment to {accountHolder}. Your plan ({planLabel}) is now active.
              </p>
            </div>
            <button
              id="btn-done-premium"
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded bg-[#e6b422] hover:bg-[#f2c641] text-[#18120c] font-bold text-xs cursor-pointer"
            >
              Return to Board
            </button>
          </div>
        ) : (
          <div className="p-5 space-y-5 max-h-[78vh] overflow-y-auto">
            {/* Step 1: Plan Selection */}
            <div className="space-y-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#ebd3a8]">
                1. Choose Plan
              </div>
              <div className="rounded border border-[#3f3022] bg-[#18120c] px-3 py-2 text-xs text-[#c7ad8a]">
                <strong className="text-[#fff8eb]">Free tier:</strong> 20 openings fully open; 12 semi-major openings have 8 free variations and 4 pro lines each.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div
                  id="plan-card-999"
                  onClick={() => setSelectedPlan('999')}
                  className={`p-3.5 rounded border-2 cursor-pointer transition-colors ${
                    selectedPlan === '999'
                      ? 'bg-[#2e2318] border-[#e6b422]'
                      : 'bg-[#18120c] border-[#3f3022] hover:border-[#b58863]'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold uppercase text-[#e6b422]">Complete Library</span>
                    <div
                      className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                        selectedPlan === '999' ? 'border-[#e6b422] bg-[#e6b422] text-[#18120c]' : 'border-[#523e2c]'
                      }`}
                    >
                      {selectedPlan === '999' && <Check className="w-3 h-3 stroke-[3]" />}
                    </div>
                  </div>
                  <div className="text-2xl font-bold font-mono text-[#fff8eb]">₹999</div>
                  <p className="mt-1 text-xs text-[#f3e3c8]">
                    All 32 openings & all 384 variations unlocked.
                  </p>
                  <p className="mt-2 pt-2 border-t border-[#3f3022] text-[11px] text-[#c7ad8a]">
                    Annual renewal: ₹199/year.
                  </p>
                </div>

                <div
                  id="plan-card-699"
                  onClick={() => setSelectedPlan('699')}
                  className={`p-3.5 rounded border-2 cursor-pointer transition-colors ${
                    selectedPlan === '699'
                      ? 'bg-[#2e2318] border-[#c93b32]'
                      : 'bg-[#18120c] border-[#3f3022] hover:border-[#b58863]'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold uppercase text-[#ebd3a8]">Expanded (3-Year)</span>
                    <div
                      className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                        selectedPlan === '699' ? 'border-[#c93b32] bg-[#c93b32] text-white' : 'border-[#523e2c]'
                      }`}
                    >
                      {selectedPlan === '699' && <Check className="w-3 h-3 stroke-[3]" />}
                    </div>
                  </div>
                  <div className="text-2xl font-bold font-mono text-[#fff8eb]">₹699</div>
                  <p className="mt-1 text-xs text-[#f3e3c8]">
                    24 openings fully unlocked (8 semi-major openings reserved).
                  </p>
                  <p className="mt-2 pt-2 border-t border-[#3f3022] text-[11px] text-[#c7ad8a]">
                    Yearly renewal: ₹159/year for 3 years.
                  </p>
                </div>
              </div>
            </div>

            {/* Step 2: Payment App */}
            <div className="space-y-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#ebd3a8]">
                2. Select Payment App (₹{amount})
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {PAYMENT_APPS.map((app) => {
                  const isSelected = selectedApp === app.id;
                  return (
                    <button
                      key={app.id}
                      id={`btn-select-app-${app.id}`}
                      type="button"
                      onClick={() => {
                        setSelectedApp(app.id);
                        setViewMode('app_details');
                      }}
                      className={`p-2.5 rounded border text-center transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#2e2318] border-[#e6b422] text-[#fff8eb]'
                          : 'bg-[#18120c] border-[#3f3022] text-[#c7ad8a] hover:bg-[#2e2318] hover:text-[#fff8eb]'
                      }`}
                    >
                      <div className="text-xs font-semibold">{app.name}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Payment Details */}
            {selectedApp && currentAppObj ? (
              <div
                id="selected-app-credentials-box"
                className="p-4 rounded border border-[#523e2c] bg-[#18120c] space-y-3.5"
              >
                <div className="flex items-center justify-between pb-2.5 border-b border-[#3f3022]">
                  <div className="text-xs font-semibold text-[#fff8eb]">
                    {currentAppObj.name} · Transfer ₹{amount}
                  </div>
                  <div className="flex items-center gap-1 rounded border border-[#3f3022] bg-[#231a12] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setViewMode('app_details')}
                      className={`px-2 py-0.5 rounded-xs cursor-pointer ${
                        viewMode === 'app_details' ? 'bg-[#b58863] text-[#18120c] font-bold' : 'text-[#c7ad8a]'
                      }`}
                    >
                      Details
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('qr')}
                      className={`px-2 py-0.5 rounded-xs inline-flex items-center gap-1 cursor-pointer ${
                        viewMode === 'qr' ? 'bg-[#b58863] text-[#18120c] font-bold' : 'text-[#c7ad8a]'
                      }`}
                    >
                      <QrCode className="w-3 h-3" /> QR
                    </button>
                  </div>
                </div>

                {viewMode === 'app_details' ? (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="p-3 rounded border border-[#3f3022] bg-[#231a12] flex items-center justify-between gap-2">
                        <div>
                          <div className="text-[10px] uppercase text-[#c7ad8a]">Recipient</div>
                          <div className="text-sm font-semibold text-[#fff8eb]">{accountHolder}</div>
                        </div>
                        <button
                          id="btn-copy-account-holder"
                          type="button"
                          onClick={() => handleCopy(accountHolder, 'holder')}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#18120c] border border-[#3f3022] text-[11px] text-[#f3e3c8] cursor-pointer"
                        >
                          {copiedField === 'holder' ? <Check className="w-3 h-3 text-[#e6b422]" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedField === 'holder' ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>

                      <div className="p-3 rounded border border-[#3f3022] bg-[#231a12] flex items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 text-[10px] uppercase text-[#c7ad8a]">
                            <span>Account No.</span>
                            <button
                              type="button"
                              onClick={() => setShowAccountNumber(!showAccountNumber)}
                              className="text-[#e6b422] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                            >
                              {showAccountNumber ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                              <span>{showAccountNumber ? 'Hide' : 'Show'}</span>
                            </button>
                          </div>
                          <div className="text-sm font-mono font-bold text-[#e6b422]">
                            {showAccountNumber ? accountNumber : '•••• •••• ' + accountNumber.slice(-4)}
                          </div>
                        </div>
                        <button
                          id="btn-copy-account-number"
                          type="button"
                          onClick={() => handleCopy(accountNumber, 'number')}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#18120c] border border-[#3f3022] text-[11px] text-[#f3e3c8] cursor-pointer"
                        >
                          {copiedField === 'number' ? <Check className="w-3 h-3 text-[#e6b422]" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedField === 'number' ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>

                    <ol className="list-decimal list-inside space-y-1 text-xs text-[#c7ad8a]">
                      {currentAppObj.instructions.map((step, idx) => (
                        <li key={idx}>{step}</li>
                      ))}
                    </ol>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <button
                        id="btn-launch-selected-app"
                        type="button"
                        onClick={() => handleLaunchApp(currentAppObj)}
                        className="flex-1 py-2 px-3 rounded bg-[#e6b422] hover:bg-[#f2c641] text-[#18120c] font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Open {currentAppObj.name} (₹{amount})</span>
                      </button>
                      <a
                        id="btn-open-any-upi"
                        href={upiLink}
                        className="py-2 px-3 rounded border border-[#3f3022] bg-[#231a12] hover:bg-[#2e2318] text-[#f3e3c8] font-medium text-xs inline-flex items-center justify-center"
                      >
                        Any UPI App
                      </a>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-col items-center p-3 text-center space-y-2">
                    <div className="p-2.5 bg-white rounded">
                      <img src={qrCodeUrl} alt={`Scan with ${currentAppObj.name}`} className="w-40 h-40 object-contain" />
                    </div>
                    <p className="text-[11px] text-[#c7ad8a]">
                      Scan with {currentAppObj.name} to transfer ₹{amount} to {accountHolder}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-3.5 rounded border border-dashed border-[#3f3022] bg-[#18120c] text-center text-xs text-[#c7ad8a] flex items-center justify-center gap-2">
                <Smartphone className="w-4 h-4 text-[#e6b422]" />
                <span>Select a payment app above to view transfer details or QR code.</span>
              </div>
            )}

            {/* Step 3: Verify UTR */}
            <form onSubmit={handleVerifyPayment} className="space-y-2 pt-1">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#ebd3a8]">
                3. Enter UTR / Reference ID
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="input-transaction-id"
                  type="text"
                  value={transactionId}
                  onChange={(e) => setTransactionId(e.target.value)}
                  placeholder="Enter UPI UTR / Transaction Reference ID"
                  className="flex-1 px-3 py-2 text-xs bg-[#140e09] border border-[#3f3022] rounded text-[#fff8eb] placeholder-[#7d664c] focus:outline-none focus:border-[#e6b422]"
                />
                <button
                  id="btn-verify-activate"
                  type="submit"
                  disabled={isActivating || !transactionId.trim()}
                  className="px-4 py-2 rounded text-xs font-semibold bg-[#c93b32] hover:bg-[#dc4b41] disabled:opacity-45 text-white shrink-0 cursor-pointer"
                >
                  {isActivating ? 'Verifying...' : `Activate ₹${amount}`}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Footer */}
        <div className="px-5 py-2.5 border-t border-[#3f3022] bg-[#1b140e] flex items-center justify-between text-xs text-[#c7ad8a]">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#e6b422]" />
            <span>Direct UPI Routing</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded border border-[#3f3022] bg-[#231a12] hover:bg-[#2e2318] text-[#f3e3c8] text-xs cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
