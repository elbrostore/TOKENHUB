import { useState } from "react";
import { Search } from "lucide-react";
import {
  adminAllWithdrawals, adminReviewWithdrawal, adminSaveSettings,
  adminSetUserActive, adminStats, adminUsers, emailMap, fetchSettings, fetchTransactions, PAGE_SIZE,
} from "../../lib/api";
import { formatDate, formatSigned, formatTokens, friendlyError, methodLabel, transactionLabel } from "../../lib/format";
import { useAsync } from "../../hooks/useAsync";
import { useAuth } from "../../auth/useAuth";
import { Alert, Badge, EmptyState, ErrorState, Loading, Pagination, Panel, StatCard } from "../../components/ui";

const TABS = ["Overview", "Users", "Withdrawals", "Transactions", "Settings"] as const;
type Tab = (typeof TABS)[number];

export function Admin() {
  const { isAdmin } = useAuth();
  const [tab, setTab] = useState<Tab>("Overview");
  // UI guard only: every admin read/write is enforced again by RLS and is_admin() checks in the database.
  if (!isAdmin) return <EmptyState title="Administrators only" text="You do not have access to this area." />;
  return (
    <>
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "active" : ""} onClick={() => setTab(t)}>{t}</button>
        ))}
      </div>
      {tab === "Overview" && <Overview />}
      {tab === "Users" && <Users />}
      {tab === "Withdrawals" && <WithdrawalsAdmin />}
      {tab === "Transactions" && <TransactionsAdmin />}
      {tab === "Settings" && <SettingsAdmin />}
    </>
  );
}

function Overview() {
  const stats = useAsync(adminStats, []);
  if (stats.loading) return <Loading />;
  if (stats.error || !stats.data) return <ErrorState message={stats.error} onRetry={stats.reload} />;
  const s = stats.data;
  return (
    <section className="stats-grid">
      <StatCard label="Users" value={formatTokens(s.users)} caption={`${s.active_users} active`} tone="blue" icon={null} />
      <StatCard label="Tokens in wallets" value={formatTokens(s.tokens_in_wallets)} caption="Outstanding liability" tone="green" icon={null} />
      <StatCard label="Tokens issued" value={formatTokens(s.tokens_issued)} caption="Rewards + referrals" tone="purple" icon={null} />
      <StatCard label="Verified completions" value={formatTokens(s.completions)} caption={`${s.active_tasks} active tasks`} tone="orange" icon={null} />
      <StatCard label="Pending withdrawals" value={formatTokens(s.pending_withdrawals)} caption={`${formatTokens(s.pending_withdrawal_tokens)} tokens on hold`} tone="orange" icon={null} />
      <StatCard label="Tokens paid out" value={formatTokens(s.paid_withdrawal_tokens)} caption="Withdrawals marked paid" tone="green" icon={null} />
      <StatCard label="Rejected provider events" value={formatTokens(s.rejected_provider_events)} caption="Possible fraud or misconfiguration" tone="purple" icon={null} />
    </section>
  );
}

function Users() {
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [msg, setMsg] = useState("");
  const users = useAsync(() => adminUsers(query, page), [query, page]);

  const toggle = async (id: string, active: boolean) => {
    setMsg("");
    try { await adminSetUserActive(id, active); users.reload(); } catch (e) { setMsg(friendlyError(e)); }
  };
  const total = users.data?.[0]?.total_count ?? 0;

  return (
    <Panel kicker="ACCOUNTS" title="User management">
      <form className="filters" onSubmit={(e: FormEvent) => { e.preventDefault(); setPage(0); setQuery(search.trim()); }}>
        <label className="grow">Search<input placeholder="Email or username" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
        <button className="ghost-button" type="submit"><Search size={15} /> Search</button>
      </form>
      {msg && <Alert kind="error" onClose={() => setMsg("")}>{msg}</Alert>}
      {users.loading ? <Loading /> : users.error ? <ErrorState message={users.error} onRetry={users.reload} /> :
        !users.data?.length ? <EmptyState title="No users found" /> : (
          <div className="table-scroll"><table className="data-table">
            <thead><tr><th>User</th><th>Joined</th><th className="num">Balance</th><th className="num">Earned</th><th>Status</th><th /></tr></thead>
            <tbody>{users.data.map((u) => (
              <tr key={u.id}>
                <td>{u.email ?? u.id}{u.username ? ` (${u.username})` : ""}{u.is_admin && <span className="chip">admin</span>}</td>
                <td>{formatDate(u.created_at)}</td>
                <td className="num">{formatTokens(u.balance)}</td><td className="num">{formatTokens(u.lifetime_earned)}</td>
                <td><Badge status={u.is_active ? "completed" : "rejected"} /></td>
                <td>{u.id !== user?.id && <button className="ghost-button small" onClick={() => toggle(u.id, !u.is_active)}>{u.is_active ? "Suspend" : "Reactivate"}</button>}</td>
              </tr>))}
            </tbody></table></div>
        )}
      <Pagination page={page} total={total} onPage={setPage} />
    </Panel>
  );
}

function WithdrawalsAdmin() {
  const [status, setStatus] = useState("pending");
  const list = useAsync(() => adminAllWithdrawals(status), [status]);
  const [msg, setMsg] = useState("");
  const [note, setNote] = useState<Record<string, string>>({});

  const act = async (id: string, action: "approve" | "reject" | "pay") => {
    setMsg("");
    try { await adminReviewWithdrawal(id, action, note[id] ?? ""); list.reload(); } catch (e) { setMsg(friendlyError(e)); }
  };

  return (
    <Panel kicker="PAYOUTS" title="Withdrawal management" subtitle="Rejecting a request returns the tokens to the user's wallet exactly once.">
      <div className="filters"><label>Status
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="pending">Pending</option><option value="approved">Approved</option><option value="paid">Paid</option><option value="rejected">Rejected</option><option value="">All</option>
        </select></label></div>
      {msg && <Alert kind="error" onClose={() => setMsg("")}>{msg}</Alert>}
      {list.loading ? <Loading /> : list.error ? <ErrorState message={list.error} onRetry={list.reload} /> :
        !list.data?.length ? <EmptyState title="No withdrawal requests" /> : (
          <div className="table-scroll"><table className="data-table">
            <thead><tr><th>User</th><th>Requested</th><th className="num">Amount</th><th>Method / details</th><th>Status</th><th>Decision</th></tr></thead>
            <tbody>{list.data.map((w) => (
              <tr key={w.id}>
                <td>{w.email ?? w.user_id}</td><td>{formatDate(w.created_at)}</td><td className="num">{formatTokens(w.amount_tokens ?? w.amount)}</td>
                <td>
  {methodLabel(w.payout_details?.requested_method ?? w.method ?? w.payout_method)}
  <br />
  <code>{w.payout_details?.destination ?? w.destination ?? ""}</code>
</td><td><Badge status={w.status} /></td>
                <td className="actions">
                  {(w.status === "pending" || w.status === "approved") && (<>
                    <input className="note-input" placeholder="Note (optional)" value={note[w.id] ?? ""} onChange={(e) => setNote({ ...note, [w.id]: e.target.value })} aria-label="Admin note" />
                    {w.status === "pending" && <button className="ghost-button small" onClick={() => act(w.id, "approve")}>Approve</button>}
                    {w.status === "approved" && <button className="ghost-button small" onClick={() => act(w.id, "pay")}>Mark paid</button>}
                    <button className="ghost-button small danger" onClick={() => act(w.id, "reject")}>Reject</button>
                  </>)}
                </td>
              </tr>))}
            </tbody></table></div>
        )}
    </Panel>
  );
}

function TransactionsAdmin() {
  const [page, setPage] = useState(0);
  const result = useAsync(async () => {
    const r = await fetchTransactions({ page, filter: "all" });
    const emails = await emailMap(r.rows.map((t) => t.user_id));
    return { ...r, emails };
  }, [page]);
  return (
    <Panel kicker="MONITORING" title="All transactions" subtitle={`${PAGE_SIZE} per page, newest first.`}>
      {result.loading ? <Loading /> : result.error ? <ErrorState message={result.error} onRetry={result.reload} /> :
        !result.data?.rows.length ? <EmptyState title="No transactions yet" /> : (
          <div className="table-scroll"><table className="data-table">
            <thead><tr><th>User</th><th>Type</th><th>Description</th><th>Date</th><th className="num">Amount</th></tr></thead>
            <tbody>{result.data.rows.map((t) => (
              <tr key={t.id}><td>{result.data!.emails.get(t.user_id) ?? t.user_id}</td><td>{transactionLabel(t.type)}</td><td>{t.description ?? "—"}</td><td>{formatDate(t.created_at)}</td>
                <td className={`num ${(t.amount ?? 0) >= 0 ? "positive" : "negative"}`}>{formatSigned(t.amount)}</td></tr>))}
            </tbody></table></div>
        )}
      <Pagination page={page} total={result.data?.total ?? 0} onPage={setPage} />
    </Panel>
  );
}

function SettingsAdmin() {
  const settings = useAsync(fetchSettings, []);
  const [min, setMin] = useState<string | null>(null);
  const [ref, setRef] = useState<string | null>(null);
  const [methods, setMethods] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  if (settings.loading) return <Loading />;
  if (settings.error || !settings.data) return <ErrorState message={settings.error} onRetry={settings.reload} />;
  const s = settings.data;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await adminSaveSettings({
        min_withdrawal_tokens: Math.max(1, Math.floor(Number(min ?? s.min_withdrawal_tokens))),
        referral_reward_tokens: Math.max(0, Math.floor(Number(ref ?? s.referral_reward_tokens))),
        payout_methods: (methods ?? s.payout_methods.join(",")).split(",").map((m) => m.trim().toLowerCase().replace(/\s+/g, "_")).filter(Boolean),
      });
      setMsg({ kind: "success", text: "Settings saved." }); settings.reload();
    } catch (e) { setMsg({ kind: "error", text: friendlyError(e) }); }
  };

  return (
    <Panel kicker="CONFIGURATION" title="Platform settings" subtitle="Applies immediately to new withdrawals and referral rewards.">
      {msg && <Alert kind={msg.kind} onClose={() => setMsg(null)}>{msg.text}</Alert>}
      <form className="stack-form" onSubmit={save}>
        <label htmlFor="s-min">Minimum withdrawal (tokens)</label>
        <input id="s-min" type="number" min={1} value={min ?? s.min_withdrawal_tokens} onChange={(e) => setMin(e.target.value)} />
        <label htmlFor="s-ref">Referral reward (tokens, 0 disables)</label>
        <input id="s-ref" type="number" min={0} value={ref ?? s.referral_reward_tokens} onChange={(e) => setRef(e.target.value)} />
        <label htmlFor="s-methods">Payout methods (comma separated keys)</label>
        <input id="s-methods" value={methods ?? s.payout_methods.join(", ")} onChange={(e) => setMethods(e.target.value)} />
        <button className="primary-button" type="submit">Save settings</button>
      </form>
    </Panel>
  );
}
