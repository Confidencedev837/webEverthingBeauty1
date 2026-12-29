import React, { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  RotateCcw,
  Briefcase,
  Users,
  Calendar,
  Loader2,
  CheckCircle,
} from 'lucide-react';
import {
  AdminArchiveVaultData,
  adminSetArchiveState,
  adminBulkRestoreArchive,
} from '../../services/adminOpsService';
import { formatAdminPostTime } from '../../services/dateFormatter';
import ConfirmActionModal from '../ConfirmActionModal';
import { useSnackbar } from '../Snackbar';

type VaultEntityTab = 'services' | 'accounts' | 'bookings';

interface AdminArchiveVaultPanelProps {
  vault: AdminArchiveVaultData;
  liveCounts: {
    services: number;
    accounts: number;
    activeBookings: number;
    totalBookings: number;
  };
  onRefresh: () => void;
}

const AdminArchiveVaultPanel: React.FC<AdminArchiveVaultPanelProps> = ({
  vault,
  liveCounts,
  onRefresh,
}) => {
  const { showSnackbar } = useSnackbar();
  const prefersReducedMotion = useReducedMotion() ?? false;

  const [subTab, setSubTab] = useState<VaultEntityTab>('services');
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [bulkEntityToRestore, setBulkEntityToRestore] = useState<'service' | 'profile' | 'booking' | null>(null);
  const [bulkRestoring, setBulkRestoring] = useState(false);

  const handleRestoreOne = async (
    entity: 'service' | 'profile' | 'booking',
    id: string,
    label: string
  ) => {
    setRestoringId(id);
    const res = await adminSetArchiveState({ entity, id, archived: false });
    setRestoringId(null);

    if (!res.success) {
      showSnackbar(res.error || 'Could not restore that item right now.', 'error');
      return;
    }

    showSnackbar(`Restored "${label}" back to live view.`, 'success');
    onRefresh();
  };

  const handleConfirmBulkRestore = async () => {
    if (!bulkEntityToRestore) return;
    setBulkRestoring(true);
    const res = await adminBulkRestoreArchive(bulkEntityToRestore);
    setBulkRestoring(false);
    setBulkEntityToRestore(null);

    if (!res.success) {
      showSnackbar(res.error || 'Could not restore archived items right now.', 'error');
      return;
    }

    const label =
      bulkEntityToRestore === 'service'
        ? 'services'
        : bulkEntityToRestore === 'profile'
          ? 'accounts'
          : 'bookings';
    showSnackbar(`Restored ${res.restoredCount || 0} archived ${label}.`, 'success');
    onRefresh();
  };

  const tabs: Array<{ id: VaultEntityTab; label: string; count: number; entity: 'service' | 'profile' | 'booking' }> = [
    { id: 'services', label: 'Archived Services', count: vault.services.length, entity: 'service' },
    { id: 'accounts', label: 'Archived Accounts', count: vault.accounts.length, entity: 'profile' },
    { id: 'bookings', label: 'Archived Bookings', count: vault.bookings.length, entity: 'booking' },
  ];

  const activeTabMeta = tabs.find((t) => t.id === subTab) || tabs[0];

  return (
    <div className="space-y-7 min-w-0 overflow-x-clip">
      {/* Clean Live vs Archived Launch Readiness Summary */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-5 border-y border-[#E5DCF2] dark:border-white/[0.08]">
        <div>
          <div className="text-xs font-semibold text-brand-interactive inline-flex items-center gap-1.5">
            <Briefcase className="w-3.5 h-3.5" />
            <span>Services Catalog</span>
          </div>
          <div className="text-xl font-bold tabular-nums text-[#191521] dark:text-white mt-1">
            {liveCounts.services} live · {vault.services.length} archived
          </div>
          <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
            Archived listings are hidden from public feeds and emails.
          </p>
        </div>

        <div className="sm:pl-4 sm:border-l border-[#E5DCF2] dark:border-white/[0.08]">
          <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" />
            <span>Member Accounts</span>
          </div>
          <div className="text-xl font-bold tabular-nums text-[#191521] dark:text-white mt-1">
            {liveCounts.accounts} live · {vault.accounts.length} archived
          </div>
          <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
            Real signups stay active; mock test accounts stay tucked away.
          </p>
        </div>

        <div className="sm:pl-4 sm:border-l border-[#E5DCF2] dark:border-white/[0.08]">
          <div className="text-xs font-semibold text-amber-600 dark:text-amber-400 inline-flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5" />
            <span>Bookings Ledger</span>
          </div>
          <div className="text-xl font-bold tabular-nums text-[#191521] dark:text-white mt-1">
            {liveCounts.activeBookings} active · {vault.bookings.length} archived
          </div>
          <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
            Only the 2 most current active bookings remain open for launch.
          </p>
        </div>
      </section>

      {/* Tabs + Optional Bulk Restore Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-6 overflow-x-auto no-scrollbar border-b border-black/[0.08] dark:border-white/[0.09] sm:border-b-0">
          {tabs.map((tab) => {
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`relative pb-2.5 text-xs sm:text-sm whitespace-nowrap inline-flex items-baseline gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? 'font-bold text-[#191521] dark:text-white'
                    : 'font-medium text-[#6C6578] dark:text-[#9A95A6] hover:text-[#191521] dark:hover:text-white'
                }`}
              >
                <span>{tab.label}</span>
                <span className="text-[11px] font-semibold tabular-nums opacity-70">
                  {tab.count}
                </span>
                {active && (
                  <motion.span
                    layoutId="archive-vault-underline"
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : { type: 'spring', stiffness: 460, damping: 32 }
                    }
                    className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-brand-interactive dark:bg-brand-accent"
                  />
                )}
              </button>
            );
          })}
        </div>

        {activeTabMeta.count > 0 && (
          <button
            type="button"
            onClick={() => setBulkEntityToRestore(activeTabMeta.entity)}
            className="self-start sm:self-auto shrink-0 min-h-[40px] px-4 rounded-full bg-white dark:bg-white/[0.06] border border-[#E5DCF2] dark:border-white/10 hover:border-brand-interactive/50 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restore All ({activeTabMeta.count})</span>
          </button>
        )}
      </div>

      {/* LIST 1: ARCHIVED SERVICES */}
      {subTab === 'services' && (
        vault.services.length === 0 ? (
          <div className="py-10 text-center space-y-1.5 border-y border-[#E5DCF2] dark:border-white/[0.08]">
            <CheckCircle className="w-5 h-5 text-emerald-600 dark:text-emerald-400 mx-auto" />
            <p className="text-sm font-bold text-[#191521] dark:text-white">No archived services</p>
            <p className="text-xs text-[#6E677D] dark:text-[#9690A6]">
              All service listings are currently live.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-y border-[#E5DCF2] dark:border-white/[0.08]">
            {vault.services.map((svc) => (
              <div
                key={svc.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm"
              >
                <div className="min-w-0">
                  <p className="font-bold text-[#191521] dark:text-white truncate">{svc.name}</p>
                  <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                    {svc.agentName} · {svc.category} · ₦{svc.price.toLocaleString()}
                    {svc.archivedAt ? ` · archived ${formatAdminPostTime(svc.archivedAt)}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={restoringId === svc.id}
                  onClick={() => void handleRestoreOne('service', svc.id, svc.name)}
                  className="self-start sm:self-center shrink-0 min-h-[40px] px-4 rounded-full bg-brand-interactive hover:bg-brand-interactive/90 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                >
                  {restoringId === svc.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="w-3.5 h-3.5" />
                  )}
                  <span>Restore</span>
                </button>
              </div>
            ))}
          </div>
        )
      )}

      {/* LIST 2: ARCHIVED ACCOUNTS */}
      {subTab === 'accounts' && (
        vault.accounts.length === 0 ? (
          <div className="py-10 text-center space-y-1.5 border-y border-[#E5DCF2] dark:border-white/[0.08]">
            <CheckCircle className="w-5 h-5 text-emerald-600 dark:text-emerald-400 mx-auto" />
            <p className="text-sm font-bold text-[#191521] dark:text-white">No archived accounts</p>
            <p className="text-xs text-[#6E677D] dark:text-[#9690A6]">
              Every account in the database is currently active.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-y border-[#E5DCF2] dark:border-white/[0.08]">
            {vault.accounts.map((acc) => (
              <div
                key={acc.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm"
              >
                <div className="min-w-0">
                  <p className="font-bold text-[#191521] dark:text-white truncate">
                    {acc.name}{' '}
                    <span className="font-medium text-xs text-[#6E677D] dark:text-[#9690A6]">
                      ({acc.userType === 'agent' ? 'Beauty Agent' : 'Customer'})
                    </span>
                  </p>
                  <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5 truncate">
                    {acc.email || 'No email'}
                    {acc.archivedAt ? ` · archived ${formatAdminPostTime(acc.archivedAt)}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={restoringId === acc.id}
                  onClick={() => void handleRestoreOne('profile', acc.id, acc.name)}
                  className="self-start sm:self-center shrink-0 min-h-[40px] px-4 rounded-full bg-brand-interactive hover:bg-brand-interactive/90 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                >
                  {restoringId === acc.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="w-3.5 h-3.5" />
                  )}
                  <span>Restore</span>
                </button>
              </div>
            ))}
          </div>
        )
      )}

      {/* LIST 3: ARCHIVED BOOKINGS */}
      {subTab === 'bookings' && (
        vault.bookings.length === 0 ? (
          <div className="py-10 text-center space-y-1.5 border-y border-[#E5DCF2] dark:border-white/[0.08]">
            <CheckCircle className="w-5 h-5 text-emerald-600 dark:text-emerald-400 mx-auto" />
            <p className="text-sm font-bold text-[#191521] dark:text-white">No archived bookings</p>
            <p className="text-xs text-[#6E677D] dark:text-[#9690A6]">
              No bookings are currently held in the archive vault.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-y border-[#E5DCF2] dark:border-white/[0.08]">
            {vault.bookings.map((bk) => (
              <div
                key={bk.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold tabular-nums text-brand-interactive">
                      {bk.shortCode}
                    </span>
                    <span className="font-bold text-[#191521] dark:text-white truncate">
                      {bk.serviceName}
                    </span>
                    <span className="text-xs text-[#6E677D] dark:text-[#9690A6]">
                      · ₦{bk.amountNgn.toLocaleString()} · {bk.status}
                    </span>
                  </div>
                  <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                    {bk.customerName} with {bk.agentName}
                    {bk.date ? ` · ${bk.date}` : ''}
                    {bk.archivedAt ? ` · archived ${formatAdminPostTime(bk.archivedAt)}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={restoringId === bk.id}
                  onClick={() => void handleRestoreOne('booking', bk.id, bk.shortCode)}
                  className="self-start sm:self-center shrink-0 min-h-[40px] px-4 rounded-full bg-brand-interactive hover:bg-brand-interactive/90 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                >
                  {restoringId === bk.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="w-3.5 h-3.5" />
                  )}
                  <span>Restore</span>
                </button>
              </div>
            ))}
          </div>
        )
      )}

      <ConfirmActionModal
        isOpen={bulkEntityToRestore !== null}
        question={
          bulkEntityToRestore === 'service'
            ? `Are you sure you want to restore all ${vault.services.length} archived services?`
            : bulkEntityToRestore === 'profile'
              ? `Are you sure you want to restore all ${vault.accounts.length} archived accounts?`
              : `Are you sure you want to restore all ${vault.bookings.length} archived bookings?`
        }
        description={
          bulkEntityToRestore === 'service'
            ? 'They will reappear immediately on the live public catalog.'
            : bulkEntityToRestore === 'profile'
              ? 'They will reappear immediately in the live Users & Beauty Agents lists.'
              : 'They will reappear immediately in the live bookings ledger.'
        }
        tone="brand"
        confirmLabel={bulkRestoring ? 'Restoring...' : 'Yes, Restore All'}
        cancelLabel="Go Back"
        isLoading={bulkRestoring}
        onClose={() => {
          if (!bulkRestoring) setBulkEntityToRestore(null);
        }}
        onConfirm={() => void handleConfirmBulkRestore()}
      />
    </div>
  );
};

export default AdminArchiveVaultPanel;
