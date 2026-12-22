'use client';
import { useState, useEffect } from 'react';
import { adminAPI } from '../../../lib/api';
import AdminLayout from '../AdminLayout';
import Modal from '../../../components/shared/Modal';
import ConfirmDialog from '../../../components/shared/ConfirmDialog';
import { Search, Ban, CheckCircle, Edit2, Users, ChevronLeft, ChevronRight, Coins, Wallet, Send, AlertTriangle, Copy, DollarSign, Loader2, Pencil } from 'lucide-react';
import toast from 'react-hot-toast';

export default function AdminUsersPage() {
  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [minUsdt, setMinUsdt] = useState('');
  const [usdtFilterActive, setUsdtFilterActive] = useState(false);
  const [totalUsdt, setTotalUsdt] = useState(null);
  const [usdtCalculating, setUsdtCalculating] = useState(true);
  const [selectedUser, setSelectedUser] = useState(null);
  const [nftModal, setNftModal] = useState(false);
  const [nftAmount, setNftAmount] = useState('');
  const [nftNote, setNftNote] = useState('');
  const [adjusting, setAdjusting] = useState(false);
  const [blockConfirm, setBlockConfirm] = useState({ show: false, id: null, blocked: false });

  // Transfer states
  const [transferModal, setTransferModal] = useState(false);
  const [transferUser, setTransferUser] = useState(null);
  const [transferAddress, setTransferAddress] = useState('');
  const [transferAmount, setTransferAmount] = useState('');
  const [transferConfirm, setTransferConfirm] = useState(false);
  const [transferring, setTransferring] = useState(false);
  const [adminWalletAddress, setAdminWalletAddress] = useState('');
  const [transferLiveUsdt, setTransferLiveUsdt] = useState(null);
  const [transferUsdtLoading, setTransferUsdtLoading] = useState(false);
  const [addressEditable, setAddressEditable] = useState(false);

  const fetchUsers = async (retryCount = 0) => {
    setLoading(true);
    setLoadError(false);
    try {
      const res = await adminAPI.getUsers({ page, limit: 20, search, minUsdt: usdtFilterActive ? minUsdt : '' });
      if (!res.data?.data?.users) throw new Error('Invalid response');
      // Show users immediately from DB (already sorted by saved USDT)
      setUsers(res.data.data.users);
      setPagination(res.data.data.pagination);
    } catch (err) {
      if (retryCount < 4) {
        await new Promise(resolve => setTimeout(resolve, (retryCount + 1) * 1000));
        return fetchUsers(retryCount + 1);
      }
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  // Silently refresh USDT from blockchain for current page users (non-blocking)
  const silentRefreshUsdt = async (usersList) => {
    const walletsToFetch = usersList
      .filter((u) => u.walletAddress)
      .map((u) => ({ walletAddress: u.walletAddress, network: u.network || 'BSC' }));

    if (walletsToFetch.length === 0) return;

    try {
      const res = await adminAPI.fetchUsdtBalances({ wallets: walletsToFetch });
      const balances = res.data.data.balances;

      // Update display with fresh values
      setUsers((prev) => prev.map((u) => {
        if (u.walletAddress && balances[u.walletAddress.toLowerCase()] !== undefined) {
          return { ...u, walletUsdt: balances[u.walletAddress.toLowerCase()] };
        }
        return u;
      }));
    } catch (_) {}
  };

  // Fetch total USDT — instant from DB (populated by background sync).
  // Refresh button triggers a fresh blockchain sync.
  const fetchTotalUsdt = async () => {
    setUsdtCalculating(true);
    try {
      const res = await adminAPI.getTotalUsdt();
      setTotalUsdt(res.data.data.totalUsdt);
    } catch (_) {
      setTotalUsdt(null);
    } finally {
      setUsdtCalculating(false);
    }
  };

  // Refresh USDT totals (re-fetch from DB & trigger background sync)
  const handleRefreshUsdt = async () => {
    setUsdtCalculating(true);
    try {
      // Trigger background sync (non-blocking)
      adminAPI.triggerUsdtSync().catch(() => {});
      // Re-fetch totals from DB immediately
      const res = await adminAPI.getTotalUsdt();
      setTotalUsdt(res.data.data.totalUsdt);
      toast.success('Totals refreshed');
    } catch (_) {
      toast.error('Failed to refresh');
    } finally {
      setUsdtCalculating(false);
    }
  };

  // Fetch admin wallet address once on mount
  useEffect(() => {
    adminAPI.getSettings()
      .then((res) => setAdminWalletAddress(res.data.data.adminWalletAddress || ''))
      .catch(() => {});
    fetchTotalUsdt();
  }, []);

  useEffect(() => { fetchUsers(); }, [page, search, usdtFilterActive]);

  // After users load, silently refresh their USDT in background
  useEffect(() => {
    if (users.length > 0 && !loading) {
      silentRefreshUsdt(users);
    }
  }, [loading]);

  const handleBlock = async (id) => {
    setBlockConfirm({ show: false, id: null, blocked: false });
    try {
      const res = await adminAPI.blockUser(id);
      toast.success(res.data.message);
      fetchUsers();
    } catch (_) { toast.error('Action failed'); }
  };

  const openNFTModal = (user) => {
    setSelectedUser(user);
    setNftAmount('');
    setNftNote('');
    setNftModal(true);
  };

  const handleAdjustNFT = async () => {
    if (!nftAmount) { toast.error('Enter amount'); return; }
    setAdjusting(true);
    try {
      await adminAPI.adjustNFTBalance(selectedUser._id, { amount: parseFloat(nftAmount), description: nftNote });
      toast.success('NFT balance adjusted');
      setNftModal(false);
      fetchUsers();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed');
    } finally {
      setAdjusting(false);
    }
  };

  const openTransferModal = async (user) => {
    setTransferUser(user);
    setTransferAddress(adminWalletAddress);
    setTransferAmount('');
    setTransferLiveUsdt(null);
    setTransferUsdtLoading(true);
    setAddressEditable(false);
    setTransferModal(true);

    // Fetch live blockchain balance for this user
    try {
      const res = await adminAPI.fetchUsdtBalances({ wallets: [{ walletAddress: user.walletAddress, network: user.network || 'BSC' }] });
      const balance = res.data.data.balances[user.walletAddress.toLowerCase()] || '0';
      setTransferLiveUsdt(balance);
      setTransferUser(prev => ({ ...prev, walletUsdt: balance }));
    } catch (_) {
      setTransferLiveUsdt(user.walletUsdt || '0');
    } finally {
      setTransferUsdtLoading(false);
    }
  };

  const handleTransferSubmit = () => {
    if (!transferAddress || !transferAddress.startsWith('0x') || transferAddress.length !== 42) {
      toast.error('Enter a valid wallet address (0x...)');
      return;
    }
    if (!transferAmount || parseFloat(transferAmount) <= 0) {
      toast.error('Enter a valid amount');
      return;
    }
    if (parseFloat(transferAmount) > parseFloat(transferLiveUsdt || transferUser?.walletUsdt || 0)) {
      toast.error('Amount exceeds user wallet USDT balance');
      return;
    }
    // Show confirmation
    setTransferConfirm(true);
  };

  const handleTransferConfirm = async () => {
    setTransferConfirm(false);
    setTransferring(true);
    try {
      const res = await adminAPI.createTransferRequest({
        userId: transferUser._id,
        toAddress: transferAddress,
        amount: parseFloat(transferAmount),
      });
      toast.success(res.data.message || 'Transfer completed!');
      setTransferModal(false);
      fetchUsers(); // Refresh to show updated USDT balance
    } catch (err) {
      toast.error(err.response?.data?.message || 'Transfer failed');
    } finally {
      setTransferring(false);
    }
  };

  return (
    <AdminLayout currentPage="users">
      {/* ── Total USDT Banner (theme colors) ── */}
      <div className="relative overflow-hidden bg-gradient-to-r from-primary-900/40 via-dark-800 to-dark-800 border border-primary-700/30 rounded-xl p-4 mb-5">
        <div className="absolute top-0 right-0 w-40 h-40 bg-primary-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="relative">
              <div className="absolute inset-0 bg-primary-500/30 rounded-lg blur-md" />
              <div className="relative w-10 h-10 bg-primary-600/20 rounded-lg flex items-center justify-center border border-primary-500/30">
                <DollarSign className="w-5 h-5 text-primary-400" />
              </div>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-primary-300/80 uppercase tracking-wider mb-0.5">Total Users USDT</p>
              <p className="text-xl sm:text-2xl font-bold text-white">
                {usdtCalculating ? (
                  <span className="flex items-center gap-2 text-sm text-slate-400">
                    <Loader2 className="w-4 h-4 animate-spin" /> Loading...
                  </span>
                ) : totalUsdt !== null ? (
                  `$${parseFloat(totalUsdt).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                ) : (
                  <span className="text-sm text-slate-500">Failed to load</span>
                )}
              </p>
              <p className="text-[10px] text-slate-500 mt-0.5">All Networks · Synced from Blockchain</p>
            </div>
          </div>
          <button
            onClick={handleRefreshUsdt}
            disabled={usdtCalculating}
            className="flex items-center gap-2 px-3 py-2 bg-primary-600 hover:bg-primary-500 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg text-xs font-medium text-white transition-all"
          >
            <Loader2 className={`w-3.5 h-3.5 ${usdtCalculating ? 'animate-spin' : ''}`} />
            {usdtCalculating ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      {/* ── Header & Search/Filter (theme colors) ── */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-5">
        <div>
          <h1 className="text-xl font-bold text-white mb-0.5">Users</h1>
          <p className="text-xs text-slate-500">{pagination.total || 0} registered users</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 w-full lg:w-auto">
          {/* Search */}
          <div className="relative flex-1 sm:flex-none sm:w-56">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              placeholder="Search mobile or wallet..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              className="w-full bg-dark-800 border border-dark-700 hover:border-dark-600 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 rounded-lg pl-10 pr-3 py-2 text-sm text-white placeholder-slate-500 outline-none transition-all"
            />
          </div>
          {/* USDT Filter */}
          <div className="flex items-center gap-2">
            <div className="relative w-56">
              <DollarSign className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="number"
                placeholder="Min USDT"
                value={minUsdt}
                onChange={(e) => { setMinUsdt(e.target.value); setUsdtFilterActive(!!e.target.value); setPage(1); }}
                className="w-full bg-dark-800 border border-dark-700 hover:border-dark-600 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 rounded-lg pl-9 pr-3 py-2 text-sm text-white placeholder-slate-500 outline-none transition-all"
              />
            </div>
            {usdtFilterActive && (
              <button
                onClick={() => { setMinUsdt(''); setUsdtFilterActive(false); setPage(1); }}
                className="px-2.5 py-2 bg-red-900/20 border border-red-800/30 text-red-400 rounded-lg text-xs font-medium hover:bg-red-900/30 transition-all flex items-center gap-1"
              >
                ✕ Clear
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── Users List (compact cards, theme colors) ── */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {Array(8).fill(0).map((_, i) => (
            <div key={i} className="bg-dark-800 rounded-xl border border-dark-700 p-4 h-40 animate-pulse" />
          ))}
        </div>
      ) : loadError ? (
        <div className="bg-dark-800 rounded-xl border border-dark-700 text-center py-12">
          <AlertTriangle className="w-12 h-12 mx-auto mb-3 text-yellow-500" />
          <p className="text-white font-semibold mb-1">Failed to load users</p>
          <p className="text-slate-500 text-sm mb-4">Server is slow or not responding. Try again.</p>
          <button onClick={() => fetchUsers()} className="px-5 py-2 bg-primary-600 hover:bg-primary-500 text-white rounded-lg text-sm font-medium transition-colors">
            Retry
          </button>
        </div>
      ) : users.length === 0 ? (
        <div className="bg-dark-800 rounded-xl border border-dark-700 text-center py-12">
          <Users className="w-12 h-12 mx-auto mb-3 text-slate-600" />
          <p className="text-slate-500 font-medium">No users found</p>
          <p className="text-slate-600 text-xs mt-1">Try adjusting your search or filters</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {users.map((u) => (
            <div key={u._id} className="group bg-dark-800 rounded-xl border border-dark-700 hover:border-primary-500/50 hover:shadow-lg hover:shadow-primary-900/10 transition-all duration-300 overflow-hidden">
              {/* Header strip */}
              <div className="h-1 bg-gradient-to-r from-primary-500 to-violet-500" />

              <div className="p-4">
                {/* User info row */}
                <div className="flex items-start gap-2.5 mb-3">
                  <div className="relative flex-shrink-0">
                    <div className="absolute inset-0 bg-primary-500/30 rounded-full blur-md group-hover:bg-primary-500/40 transition-all" />
                    <div className="relative w-10 h-10 bg-primary-600/20 rounded-full flex items-center justify-center border border-primary-500/30">
                      <span className="text-base font-bold text-primary-300">{u.name?.charAt(0)?.toUpperCase()}</span>
                    </div>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-white text-sm truncate">{u.name}</p>
                    <p className="text-[11px] text-slate-500 truncate">{u.email}</p>
                    <p className="text-[11px] text-slate-600 mt-0.5">{u.mobile}</p>
                  </div>
                  {u.isBlocked
                    ? <span className="flex-shrink-0 px-1.5 py-0.5 bg-red-900/30 border border-red-800/30 text-red-400 rounded text-[9px] font-semibold uppercase tracking-wider">Blocked</span>
                    : u.isVerified
                    ? <span className="flex-shrink-0 px-1.5 py-0.5 bg-emerald-900/30 border border-emerald-800/30 text-emerald-400 rounded text-[9px] font-semibold uppercase tracking-wider">Active</span>
                    : <span className="flex-shrink-0 px-1.5 py-0.5 bg-amber-900/30 border border-amber-800/30 text-amber-400 rounded text-[9px] font-semibold uppercase tracking-wider">Pending</span>
                  }
                </div>

                {/* Stats grid (smaller) */}
                <div className="grid grid-cols-3 gap-1.5 mb-3">
                  <div className="bg-dark-700/50 rounded-lg p-1.5 text-center">
                    <p className="text-[9px] text-slate-500 uppercase tracking-wider mb-0.5">NFT</p>
                    <p className="text-xs font-bold text-primary-400">{u.nftBalance?.toLocaleString() || 0}</p>
                  </div>
                  <div className="bg-dark-700/50 rounded-lg p-1.5 text-center">
                    <p className="text-[9px] text-slate-500 uppercase tracking-wider mb-0.5">FM</p>
                    <p className="text-xs font-bold text-yellow-400">{u.fmBalance?.toLocaleString() || 0}</p>
                  </div>
                  <div className="bg-dark-700/50 rounded-lg p-1.5 text-center">
                    <p className="text-[9px] text-slate-500 uppercase tracking-wider mb-0.5">USDT</p>
                    <p className="text-xs font-bold text-emerald-400">${parseFloat(u.walletUsdt || 0).toFixed(2)}</p>
                  </div>
                </div>

                {/* Wallet address (compact) */}
                {u.walletAddress && (
                  <button
                    onClick={() => { navigator.clipboard.writeText(u.walletAddress); toast.success('Address copied!'); }}
                    className="flex items-center gap-1.5 w-full bg-dark-700/30 hover:bg-dark-700/50 border border-dark-700/50 rounded-lg px-2 py-1.5 mb-3 transition-all group-hover:border-primary-500/30"
                  >
                    <Wallet className="w-3 h-3 text-slate-500 group-hover:text-primary-400 transition-colors" />
                    <span className="text-[10px] font-mono text-slate-400 truncate flex-1 text-left">{u.walletAddress}</span>
                    <Copy className="w-2.5 h-2.5 text-slate-600 group-hover:text-primary-400 transition-colors" />
                  </button>
                )}

                {/* Network & Date */}
                <div className="flex items-center justify-between text-[10px] text-slate-600 mb-3">
                  <span className="flex items-center gap-1">
                    <span className={`w-1.5 h-1.5 rounded-full ${u.network === 'BSC' ? 'bg-yellow-500' : 'bg-purple-500'}`} />
                    {u.network}
                  </span>
                  <span>📅 {new Date(u.createdAt).toLocaleDateString()}</span>
                </div>

                {/* Actions (compact) */}
                <div className="flex gap-1.5">
                  <button
                    onClick={() => openTransferModal(u)}
                    className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5 bg-emerald-900/20 hover:bg-emerald-900/30 border border-emerald-800/30 text-emerald-400 rounded-lg text-[11px] font-medium transition-all"
                  >
                    <Send className="w-3 h-3" /> Transfer
                  </button>
                  <button
                    onClick={() => openNFTModal(u)}
                    className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5 bg-primary-900/20 hover:bg-primary-900/30 border border-primary-800/30 text-primary-400 rounded-lg text-[11px] font-medium transition-all"
                  >
                    <Edit2 className="w-3 h-3" /> NFT
                  </button>
                  <button
                    onClick={() => setBlockConfirm({ show: true, id: u._id, blocked: u.isBlocked })}
                    className={`flex-1 flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium transition-all ${
                      u.isBlocked
                        ? 'bg-emerald-900/20 hover:bg-emerald-900/30 border border-emerald-800/30 text-emerald-400'
                        : 'bg-red-900/20 hover:bg-red-900/30 border border-red-800/30 text-red-400'
                    }`}
                  >
                    {u.isBlocked ? <><CheckCircle className="w-3 h-3" /> Unblock</> : <><Ban className="w-3 h-3" /> Block</>}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Pagination (compact) ── */}
      {pagination.pages > 1 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-6 pt-4 border-t border-dark-700">
          <p className="text-xs text-slate-500">
            Page <span className="font-semibold text-white">{pagination.page}</span> of <span className="font-semibold text-white">{pagination.pages}</span>
            <span className="mx-1.5 text-slate-700">·</span>
            {pagination.total} total
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => setPage(p => Math.max(1, p-1))}
              disabled={page === 1}
              className="px-3 py-2 bg-dark-800 hover:bg-dark-700 border border-dark-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg text-xs font-medium text-white transition-all flex items-center gap-1.5"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Prev
            </button>
            <button
              onClick={() => setPage(p => Math.min(pagination.pages, p+1))}
              disabled={page === pagination.pages}
              className="px-3 py-2 bg-dark-800 hover:bg-dark-700 border border-dark-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg text-xs font-medium text-white transition-all flex items-center gap-1.5"
            >
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* NFT Adjust Modal */}
      <Modal isOpen={nftModal} onClose={() => setNftModal(false)} title={`Adjust NFT — ${selectedUser?.name}`}>
        <div className="space-y-4">
          <div className="bg-dark-700 rounded-xl p-3 flex items-center gap-3">
            <div className="w-10 h-10 bg-primary-600/20 rounded-full flex items-center justify-center">
              <span className="text-sm font-bold text-primary-400">{selectedUser?.name?.charAt(0)?.toUpperCase()}</span>
            </div>
            <div className="flex-1">
              <p className="text-sm font-medium text-white">{selectedUser?.name}</p>
              <p className="text-xs text-slate-500">{selectedUser?.email}</p>
            </div>
            <div className="text-right">
              <p className="text-xs text-slate-500">Current</p>
              <p className="text-sm font-bold text-primary-400">{selectedUser?.nftBalance || 0} NFT</p>
            </div>
          </div>
          <div>
            <label className="label">Amount (+credit / -debit)</label>
            <input type="number" value={nftAmount} onChange={(e) => setNftAmount(e.target.value)}
              className="input-field" placeholder="e.g. 50 or -10" />
            <p className="text-xs text-slate-500 mt-1">+50 adds NFTs, -10 removes</p>
          </div>
          <div>
            <label className="label">Reason</label>
            <input type="text" value={nftNote} onChange={(e) => setNftNote(e.target.value)}
              className="input-field" placeholder="Bonus, correction, etc." />
          </div>
          <button onClick={handleAdjustNFT} disabled={adjusting} className="btn-primary w-full">
            {adjusting ? 'Adjusting...' : 'Apply Adjustment'}
          </button>
        </div>
      </Modal>

      {/* Block/Unblock Confirmation */}
      <ConfirmDialog
        isOpen={blockConfirm.show}
        onClose={() => setBlockConfirm({ show: false, id: null, blocked: false })}
        onConfirm={() => handleBlock(blockConfirm.id)}
        title={blockConfirm.blocked ? 'Unblock User' : 'Block User'}
        message={blockConfirm.blocked ? 'User will be able to login and use the platform again.' : 'User will be blocked. They cannot login or withdraw.'}
        confirmText={blockConfirm.blocked ? 'Unblock' : 'Block'}
        cancelText="Cancel"
        variant={blockConfirm.blocked ? 'primary' : 'danger'}
      />

      {/* Transfer USDT Modal */}
      <Modal isOpen={transferModal} onClose={() => setTransferModal(false)} title={`Transfer USDT — ${transferUser?.name}`}>
        <div className="space-y-4">
          {/* User info card */}
          <div className="bg-dark-700 rounded-xl p-3 flex items-center gap-3">
            <div className="w-10 h-10 bg-emerald-600/20 rounded-full flex items-center justify-center">
              <span className="text-sm font-bold text-emerald-400">{transferUser?.name?.charAt(0)?.toUpperCase()}</span>
            </div>
            <div className="flex-1">
              <p className="text-sm font-medium text-white">{transferUser?.name}</p>
              <p className="text-xs text-slate-500 font-mono">{transferUser?.walletAddress ? `${transferUser.walletAddress.slice(0, 10)}...${transferUser.walletAddress.slice(-6)}` : 'No wallet'}</p>
            </div>
            <div className="text-right">
              <p className="text-xs text-slate-500">Available USDT</p>
              <p className="text-sm font-bold text-emerald-400">
                {transferUsdtLoading ? (
                  <span className="flex items-center gap-1 text-slate-400 text-xs">
                    <Loader2 className="w-3 h-3 animate-spin" /> Fetching...
                  </span>
                ) : (
                  `$${parseFloat(transferLiveUsdt || transferUser?.walletUsdt || 0).toFixed(2)}`
                )}
              </p>
            </div>
          </div>

          {/* Transfer form */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="label mb-0">Send to wallet address</label>
              <button
                type="button"
                onClick={() => setAddressEditable((v) => !v)}
                className={`flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-md transition-all ${
                  addressEditable
                    ? 'bg-primary-600/20 text-primary-300 border border-primary-500/30'
                    : 'bg-dark-700 text-slate-400 hover:text-white border border-dark-600'
                }`}
              >
                <Pencil className="w-3 h-3" /> {addressEditable ? 'Editing' : 'Edit'}
              </button>
            </div>
            <input
              type="text"
              value={transferAddress}
              readOnly={!addressEditable}
              onChange={(e) => setTransferAddress(e.target.value)}
              placeholder="0x..."
              className={`input-field font-mono text-xs transition-all ${
                addressEditable ? 'opacity-100' : 'opacity-80 cursor-not-allowed'
              }`}
            />
            {addressEditable && (
              <p className="text-[10px] text-amber-400 mt-1">
                ⚠️ Editing destination address for this transfer only. Default admin wallet will be restored next time.
              </p>
            )}
          </div>
          <div>
            <label className="label">Amount (USDT)</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={transferAmount}
              onChange={(e) => setTransferAmount(e.target.value)}
              className="input-field"
              placeholder="0.00"
            />
            <div className="flex justify-between mt-1">
              <p className="text-xs text-slate-500">Max: ${parseFloat(transferLiveUsdt || transferUser?.walletUsdt || 0).toFixed(2)}</p>
              <button
                type="button"
                onClick={() => setTransferAmount(parseFloat(transferLiveUsdt || transferUser?.walletUsdt || 0).toFixed(2))}
                className="text-xs text-primary-400 hover:text-primary-300"
              >
                Max
              </button>
            </div>
          </div>

          

          <button
            onClick={handleTransferSubmit}
            disabled={transferring}
            className="btn-primary w-full flex items-center justify-center gap-2"
          >
            {transferring ? 'Transferring...' : <><Send className="w-4 h-4" /> Transfer Now</>}
          </button>
        </div>
      </Modal>

      {/* Transfer Warning Confirmation */}
      <ConfirmDialog
        isOpen={transferConfirm}
        onClose={() => setTransferConfirm(false)}
        onConfirm={handleTransferConfirm}
        title="Confirm Transfer"
        message={`Transfer $${transferAmount} USDT from ${transferUser?.name} to ${transferAddress?.slice(0, 6)}...${transferAddress?.slice(-4)}?`}
        confirmText="Transfer"
        cancelText="Cancel"
        variant="danger"
      />
    </AdminLayout>
  );
}
