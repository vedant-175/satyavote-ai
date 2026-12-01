"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import {
  Users,
  ShieldCheck,
  Activity,
  Plus,
  Trash2,
  Search,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
} from "lucide-react";

export function AdminConsoleClient({ initialUsers = [] }) {
  const [activeTab, setActiveTab] = useState("users");

  // User Management State
  const [users, setUsers] = useState(initialUsers);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [updatingUserId, setUpdatingUserId] = useState(null);

  // Source Allowlist State
  const [sources, setSources] = useState([]);
  const [loadingSources, setLoadingSources] = useState(false);
  const [sourcesLoaded, setSourcesLoaded] = useState(false);
  const [sourceSearch, setSourceSearch] = useState("");
  const [sourceTierFilter, setSourceTierFilter] = useState("ALL");
  const [showAddSource, setShowAddSource] = useState(false);
  const [newDomain, setNewDomain] = useState("");
  const [newTier, setNewTier] = useState("CERTIFIED_FACT_CHECKER");
  const [newNotes, setNewNotes] = useState("");
  const [addingSource, setAddingSource] = useState(false);

  // Audit Log State
  const [audits, setAudits] = useState([]);
  const [loadingAudits, setLoadingAudits] = useState(false);
  const [auditsLoaded, setAuditsLoaded] = useState(false);
  const [auditSearch, setAuditSearch] = useState("");
  const [auditActorFilter, setAuditActorFilter] = useState("ALL");
  const [expandedLogId, setExpandedLogId] = useState(null);

  // Notification Toast
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((msg, type = "success") => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ msg, type });
    toastTimerRef.current = setTimeout(() => setToast(null), 2500);
  }, []);

  // Fetch Users
  const fetchUsers = useCallback(async () => {
    setLoadingUsers(true);
    try {
      const resList = await fetch("/api/admin/users/list");
      if (resList.ok) {
        const d = await resList.json();
        setUsers(d.data || []);
      }
    } catch {
      // Graceful error catch
    } finally {
      setLoadingUsers(false);
    }
  }, []);

  // Fetch Sources (supports explicit filter override to avoid stale closures)
  const fetchSources = useCallback(
    async ({ search = sourceSearch, tier = sourceTierFilter } = {}) => {
      setLoadingSources(true);
      try {
        const params = new URLSearchParams();
        if (search) params.set("search", search);
        if (tier && tier !== "ALL") params.set("tier", tier);
        const res = await fetch(`/api/admin/sources?${params.toString()}`);
        if (res.ok) {
          const d = await res.json();
          setSources(d.data || []);
          setSourcesLoaded(true);
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoadingSources(false);
      }
    },
    [sourceSearch, sourceTierFilter]
  );

  // Fetch Audit Logs (supports explicit filter override to avoid stale closures)
  const fetchAudits = useCallback(
    async ({ search = auditSearch, actorType = auditActorFilter } = {}) => {
      setLoadingAudits(true);
      try {
        const params = new URLSearchParams({ limit: "50" });
        if (search) params.set("search", search);
        if (actorType && actorType !== "ALL") params.set("actorType", actorType);
        const res = await fetch(`/api/admin/audit-logs?${params.toString()}`);
        if (res.ok) {
          const d = await res.json();
          setAudits(d.data?.logs || []);
          setAuditsLoaded(true);
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoadingAudits(false);
      }
    },
    [auditSearch, auditActorFilter]
  );

  // Lazy-load secondary tabs only on first visit (cached on tab switch)
  useEffect(() => {
    if (activeTab === "sources" && !sourcesLoaded) {
      fetchSources();
    } else if (activeTab === "audits" && !auditsLoaded) {
      fetchAudits();
    }
  }, [activeTab, sourcesLoaded, auditsLoaded, fetchSources, fetchAudits]);

  // Update user role
  const handleRoleChange = async (userId, newRole) => {
    setUpdatingUserId(userId);
    try {
      const res = await fetch(`/api/admin/users/${userId}/role`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: newRole }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error?.message || "Failed to update role", "error");
        return;
      }
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, role: newRole } : u))
      );
      showToast(`User role successfully changed to ${newRole}`);
      setAuditsLoaded(false);
    } catch {
      showToast("Network error updating user role", "error");
    } finally {
      setUpdatingUserId(null);
    }
  };

  // Add source domain
  const handleAddSource = async (e) => {
    e.preventDefault();
    if (!newDomain.trim() || addingSource) return;

    setAddingSource(true);
    try {
      const res = await fetch("/api/admin/sources", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          domain: newDomain.trim(),
          reputationTier: newTier,
          notes: newNotes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error?.message || "Failed to add domain", "error");
        return;
      }
      showToast(`Domain '${newDomain}' added to allowlist with tier ${newTier}`);
      setNewDomain("");
      setNewNotes("");
      setShowAddSource(false);
      fetchSources();
      setAuditsLoaded(false);
    } catch {
      showToast("Network error adding source profile", "error");
    } finally {
      setAddingSource(false);
    }
  };

  // Update source tier
  const handleUpdateSourceTier = async (id, domain, tier) => {
    try {
      const res = await fetch(`/api/admin/sources/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reputationTier: tier }),
      });
      if (!res.ok) {
        const err = await res.json();
        showToast(err.error?.message || "Failed to update tier", "error");
        return;
      }
      setSources((prev) =>
        prev.map((s) => (s.id === id ? { ...s, reputationTier: tier } : s))
      );
      showToast(`Updated '${domain}' to ${tier}`);
      setAuditsLoaded(false);
    } catch {
      showToast("Network error updating source tier", "error");
    }
  };

  // Delete source domain
  const handleDeleteSource = async (id, domain) => {
    if (!confirm(`Are you sure you want to remove '${domain}' from the source profiles directory?`)) {
      return;
    }
    try {
      const res = await fetch(`/api/admin/sources/${id}`, { method: "DELETE" });
      if (!res.ok) {
        showToast("Failed to delete source profile", "error");
        return;
      }
      setSources((prev) => prev.filter((s) => s.id !== id));
      showToast(`Removed '${domain}' from source directory`);
      setAuditsLoaded(false);
    } catch {
      showToast("Network error deleting source profile", "error");
    }
  };

  const getTierBadge = (t) => {
    switch (t) {
      case "OFFICIAL":
        return "bg-[#2A2234] text-[#C4A3F7] border-[#4E3866]";
      case "CERTIFIED_FACT_CHECKER":
        return "bg-[#1E2E1C] text-[#86BF78] border-[#384E34]";
      case "MAINSTREAM_NEWS":
        return "bg-[#202938] text-[#93C5FD] border-[#3B4D66]";
      case "UNRELIABLE":
        return "bg-[#331C1C] text-[#E57878] border-[#573333]";
      default:
        return "bg-[#1C211C] text-[#B9BBAF] border-[#454D3E]";
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 w-full space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between pb-6 border-b border-[#454D3E] gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-[#F1F0E8]">Administrator Console</h1>
            <span className="px-2 py-0.5 text-xs font-mono rounded bg-[#2E352D] text-[#B9BBAF] border border-[#454D3E]">
              Role: ADMIN
            </span>
          </div>
          <p className="text-sm text-[#B9BBAF] mt-1">
            User access control, reputation tier allowlists, and immutable audit trail verification.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/reviewer"
            className="px-3.5 py-2 text-xs font-medium rounded-lg bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] flex items-center gap-1.5 transition-colors shadow-2xs"
          >
            <span>Reviewer Queue Desk</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {toast && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between shadow-lg transition-all ${
            toast.type === "success"
              ? "bg-[#1E2E1C] border-[#384E34] text-[#86BF78]"
              : "bg-[#331C1C] border-[#573333] text-[#E57878]"
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-[#86BF78] shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-[#E57878] shrink-0" />
            )}
            <span>{toast.msg}</span>
          </div>
          <button onClick={() => setToast(null)} className="font-bold opacity-80 hover:opacity-100 ml-4 cursor-pointer">
            &times;
          </button>
        </div>
      )}

      {/* Admin Tabs */}
      <div className="flex items-center gap-2 border-b border-[#454D3E] pb-2">
        <button
          onClick={() => setActiveTab("users")}
          className={`px-4 py-2 text-xs font-bold rounded-lg flex items-center gap-2 transition-all cursor-pointer ${
            activeTab === "users"
              ? "bg-[#788766] text-[#F1F0E8] shadow-2xs"
              : "text-[#B9BBAF] hover:text-[#F1F0E8] hover:bg-[#252A24]"
          }`}
        >
          <Users className="w-4 h-4" />
          <span>User & Role Management ({users.length})</span>
        </button>

        <button
          onClick={() => setActiveTab("sources")}
          className={`px-4 py-2 text-xs font-bold rounded-lg flex items-center gap-2 transition-all cursor-pointer ${
            activeTab === "sources"
              ? "bg-[#788766] text-[#F1F0E8] shadow-2xs"
              : "text-[#B9BBAF] hover:text-[#F1F0E8] hover:bg-[#252A24]"
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          <span>Source Allowlist Editor ({sources.length})</span>
        </button>

        <button
          onClick={() => setActiveTab("audits")}
          className={`px-4 py-2 text-xs font-bold rounded-lg flex items-center gap-2 transition-all cursor-pointer ${
            activeTab === "audits"
              ? "bg-[#788766] text-[#F1F0E8] shadow-2xs"
              : "text-[#B9BBAF] hover:text-[#F1F0E8] hover:bg-[#252A24]"
          }`}
        >
          <Activity className="w-4 h-4" />
          <span>Immutable Audit Log Viewer ({audits.length})</span>
        </button>
      </div>

      {/* TAB 1: USER & ROLE MANAGEMENT */}
      {activeTab === "users" && (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-[#252A24] border border-[#454D3E] flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#F1F0E8]">System Users & RBAC Permissions</h2>
              <p className="text-xs text-[#B9BBAF] mt-0.5">
                Assign SUBMITTER, REVIEWER, or ADMIN roles. All role promotions/demotions are logged to the audit trail.
              </p>
            </div>
            <button
              onClick={() => fetchUsers()}
              disabled={loadingUsers}
              className="p-2 rounded-lg bg-[#1C211C] hover:bg-[#2E352D] text-[#B9BBAF] border border-[#454D3E] cursor-pointer"
              title="Refresh users"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingUsers ? "animate-spin text-[#788766]" : ""}`} />
            </button>
          </div>

          <div className="rounded-xl bg-[#252A24] border border-[#454D3E] overflow-hidden shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-[#B9BBAF]">
                <thead className="bg-[#1C211C] text-[#B9BBAF] uppercase font-mono border-b border-[#454D3E]">
                  <tr>
                    <th className="py-3 px-4">User</th>
                    <th className="py-3 px-4">Email</th>
                    <th className="py-3 px-4">Current Role</th>
                    <th className="py-3 px-4">Change Role</th>
                    <th className="py-3 px-4">Created Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#454D3E]">
                  {users.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-[#B9BBAF]">
                        {loadingUsers ? "Loading users..." : "No users found."}
                      </td>
                    </tr>
                  ) : (
                    users.map((u) => (
                      <tr key={u.id} className="hover:bg-[#2E352D]/50">
                        <td className="py-3 px-4 font-semibold text-[#F1F0E8]">
                          {u.name || "Anonymous User"}
                        </td>
                        <td className="py-3 px-4 font-mono text-[#B9BBAF]">{u.email}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded font-mono text-[10px] uppercase border font-semibold ${
                              u.role === "ADMIN"
                                ? "bg-[#2A2234] text-[#C4A3F7] border-[#4E3866]"
                                : u.role === "REVIEWER"
                                ? "bg-[#332515] text-[#E5A963] border-[#57432B]"
                                : "bg-[#1E2E1C] text-[#86BF78] border-[#384E34]"
                            }`}
                          >
                            {u.role}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <select
                            value={u.role}
                            disabled={updatingUserId === u.id}
                            onChange={(e) => handleRoleChange(u.id, e.target.value)}
                            className="bg-[#1C211C] border border-[#454D3E] rounded px-2.5 py-1 text-xs text-[#F1F0E8] focus:outline-none focus:border-[#788766] cursor-pointer disabled:opacity-50"
                          >
                            <option value="SUBMITTER">SUBMITTER</option>
                            <option value="REVIEWER">REVIEWER</option>
                            <option value="ADMIN">ADMIN</option>
                          </select>
                        </td>
                        <td className="py-3 px-4 text-[#B9BBAF] font-mono">
                          {new Date(u.createdAt).toLocaleDateString()}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SOURCE ALLOWLIST EDITOR */}
      {activeTab === "sources" && (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-[#252A24] border border-[#454D3E] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-[#F1F0E8]">Source Profile Directory & Reputation Allowlist</h2>
              <p className="text-xs text-[#B9BBAF] mt-0.5">
                Configure trusted election domains, fact-checking outlets, and untrusted sources used in evidence scoring.
              </p>
            </div>
            <button
              onClick={() => setShowAddSource(!showAddSource)}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] flex items-center gap-1.5 transition-colors cursor-pointer w-fit shadow-2xs"
            >
              <Plus className="w-4 h-4" />
              <span>Add Trusted Domain</span>
            </button>
          </div>

          {showAddSource && (
            <form
              onSubmit={handleAddSource}
              className="p-5 rounded-xl bg-[#252A24] border border-[#788766] space-y-4 shadow-md"
            >
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#86BF78]">Add Source Profile to Directory</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs text-[#B9BBAF] block mb-1">Domain Hostname:</label>
                  <input
                    type="text"
                    required
                    value={newDomain}
                    onChange={(e) => setNewDomain(e.target.value)}
                    placeholder="eci.gov.in or altnews.in"
                    className="w-full text-xs bg-[#1C211C] border border-[#454D3E] rounded-lg p-2 text-[#F1F0E8] focus:outline-none focus:border-[#788766]"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#B9BBAF] block mb-1">Reputation Tier:</label>
                  <select
                    value={newTier}
                    onChange={(e) => setNewTier(e.target.value)}
                    className="w-full text-xs bg-[#1C211C] border border-[#454D3E] rounded-lg p-2 text-[#F1F0E8] focus:outline-none focus:border-[#788766]"
                  >
                    <option value="OFFICIAL">OFFICIAL (Constitutional/Govt)</option>
                    <option value="CERTIFIED_FACT_CHECKER">CERTIFIED_FACT_CHECKER</option>
                    <option value="MAINSTREAM_NEWS">MAINSTREAM_NEWS</option>
                    <option value="USER_GENERATED">USER_GENERATED</option>
                    <option value="UNRELIABLE">UNRELIABLE (Blocked/Suspect)</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-[#B9BBAF] block mb-1">Audit Notes:</label>
                  <input
                    type="text"
                    value={newNotes}
                    onChange={(e) => setNewNotes(e.target.value)}
                    placeholder="E.g. Certified IFCN Signatory"
                    className="w-full text-xs bg-[#1C211C] border border-[#454D3E] rounded-lg p-2 text-[#F1F0E8] focus:outline-none focus:border-[#788766]"
                  />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={addingSource}
                  className="px-4 py-2 rounded-lg bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {addingSource ? "Saving..." : "Save Domain Profile"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddSource(false)}
                  className="px-4 py-2 rounded-lg bg-[#1C211C] text-[#B9BBAF] border border-[#454D3E] text-xs font-semibold hover:bg-[#2E352D] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {/* Sources Filter Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl bg-[#252A24] border border-[#454D3E]">
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#B9BBAF]">Filter Tier:</span>
              <select
                value={sourceTierFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setSourceTierFilter(val);
                  fetchSources({ tier: val });
                }}
                className="bg-[#1C211C] border border-[#454D3E] rounded px-2.5 py-1 text-xs text-[#F1F0E8] focus:outline-none focus:border-[#788766]"
              >
                <option value="ALL">All Tiers</option>
                <option value="OFFICIAL">OFFICIAL</option>
                <option value="CERTIFIED_FACT_CHECKER">CERTIFIED_FACT_CHECKER</option>
                <option value="MAINSTREAM_NEWS">MAINSTREAM_NEWS</option>
                <option value="UNRELIABLE">UNRELIABLE</option>
              </select>
            </div>

            <div className="relative min-w-[220px]">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#B9BBAF]" />
              <input
                type="text"
                value={sourceSearch}
                onChange={(e) => setSourceSearch(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && fetchSources()}
                placeholder="Search domain..."
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-[#1C211C] border border-[#454D3E] rounded-lg text-[#F1F0E8] placeholder-[#B9BBAF] focus:outline-none focus:border-[#788766]"
              />
            </div>
          </div>

          {/* Sources Table */}
          <div className="rounded-xl bg-[#252A24] border border-[#454D3E] overflow-hidden shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-[#B9BBAF]">
                <thead className="bg-[#1C211C] text-[#B9BBAF] uppercase font-mono border-b border-[#454D3E]">
                  <tr>
                    <th className="py-3 px-4">Domain</th>
                    <th className="py-3 px-4">Reputation Tier</th>
                    <th className="py-3 px-4">Domain Age</th>
                    <th className="py-3 px-4">Notes</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#454D3E]">
                  {sources.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-[#B9BBAF]">
                        {loadingSources ? "Loading sources..." : "No source profiles found."}
                      </td>
                    </tr>
                  ) : (
                    sources.map((s) => (
                      <tr key={s.id} className="hover:bg-[#2E352D]/50">
                        <td className="py-3 px-4 font-mono font-semibold text-[#F1F0E8]">
                          {s.domain}
                        </td>
                        <td className="py-3 px-4">
                          <select
                            value={s.reputationTier}
                            onChange={(e) => handleUpdateSourceTier(s.id, s.domain, e.target.value)}
                            className={`px-2 py-0.5 rounded font-mono text-[10px] uppercase border font-semibold cursor-pointer ${getTierBadge(
                              s.reputationTier
                            )}`}
                          >
                            <option value="OFFICIAL">OFFICIAL</option>
                            <option value="CERTIFIED_FACT_CHECKER">CERTIFIED_FACT_CHECKER</option>
                            <option value="MAINSTREAM_NEWS">MAINSTREAM_NEWS</option>
                            <option value="USER_GENERATED">USER_GENERATED</option>
                            <option value="UNRELIABLE">UNRELIABLE</option>
                          </select>
                        </td>
                        <td className="py-3 px-4 font-mono text-[#B9BBAF]">
                          {s.ageDays ? `${s.ageDays} days` : "Unknown"}
                        </td>
                        <td className="py-3 px-4 text-[#B9BBAF] max-w-[300px] truncate">
                          {s.notes || "—"}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            onClick={() => handleDeleteSource(s.id, s.domain)}
                            className="p-1.5 rounded text-[#E57878] hover:text-red-300 hover:bg-[#331C1C] transition-colors cursor-pointer"
                            title="Delete Source Profile"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: IMMUTABLE AUDIT LOG VIEWER */}
      {activeTab === "audits" && (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-[#252A24] border border-[#454D3E] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-[#F1F0E8]">Immutable System & Human Review Audit Trail</h2>
              <p className="text-xs text-[#B9BBAF] mt-0.5">
                Cryptographically tracked record of every pipeline step, AI judgement, reviewer approval, and role modification.
              </p>
            </div>
            <button
              onClick={() => fetchAudits()}
              disabled={loadingAudits}
              className="p-2 rounded-lg bg-[#1C211C] hover:bg-[#2E352D] text-[#B9BBAF] border border-[#454D3E] w-fit cursor-pointer"
              title="Refresh audit trail"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingAudits ? "animate-spin text-[#788766]" : ""}`} />
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl bg-[#252A24] border border-[#454D3E]">
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#B9BBAF]">Actor Type:</span>
              <select
                value={auditActorFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setAuditActorFilter(val);
                  fetchAudits({ actorType: val });
                }}
                className="bg-[#1C211C] border border-[#454D3E] rounded px-2.5 py-1 text-xs text-[#F1F0E8] focus:outline-none focus:border-[#788766]"
              >
                <option value="ALL">All Actors</option>
                <option value="USER">Human Reviewers (USER)</option>
                <option value="SYSTEM">Automated Pipeline (SYSTEM)</option>
              </select>
            </div>

            <div className="relative min-w-[240px]">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#B9BBAF]" />
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && fetchAudits()}
                placeholder="Search event or entity ID..."
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-[#1C211C] border border-[#454D3E] rounded-lg text-[#F1F0E8] placeholder-[#B9BBAF] focus:outline-none focus:border-[#788766]"
              />
            </div>
          </div>

          <div className="space-y-2">
            {audits.length === 0 ? (
              <div className="p-12 text-center bg-[#252A24] border border-[#454D3E] rounded-xl text-[#B9BBAF] text-xs">
                {loadingAudits ? "Loading audit logs..." : "No audit log entries found."}
              </div>
            ) : (
              audits.map((log) => {
                const isExpanded = expandedLogId === log.id;
                return (
                  <div
                    key={log.id}
                    className="p-3.5 rounded-xl bg-[#252A24] border border-[#454D3E] text-xs space-y-2 transition-all hover:border-[#788766]"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span
                          className={`font-mono px-2 py-0.5 rounded text-[10px] font-semibold uppercase border ${
                            log.actorType === "USER"
                              ? "bg-[#332515] text-[#E5A963] border-[#57432B]"
                              : "bg-[#1E2E1C] text-[#86BF78] border-[#384E34]"
                          }`}
                        >
                          {log.actorType}
                        </span>
                        <span className="font-bold text-[#F1F0E8]">{log.event}</span>
                        <span className="text-[#B9BBAF] font-mono text-[11px]">
                          Target: {log.entity} #{log.entityId}
                        </span>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="text-[11px] font-mono text-[#B9BBAF]">
                          {new Date(log.createdAt).toLocaleString()}
                        </span>
                        <button
                          onClick={() => setExpandedLogId(isExpanded ? null : log.id)}
                          className="text-[#B9BBAF] hover:text-[#F1F0E8] p-1 rounded cursor-pointer"
                          title="View JSON metadata"
                        >
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {isExpanded && log.metadata && (
                      <div className="mt-2 p-3 rounded-lg bg-[#1C211C] border border-[#454D3E] font-mono text-[11px] text-[#F1F0E8] overflow-x-auto">
                        <pre>{JSON.stringify(log.metadata, null, 2)}</pre>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
