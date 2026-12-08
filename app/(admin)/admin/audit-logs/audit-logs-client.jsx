"use client";

import { useState, useRef } from "react";
import { AdminSearch } from "@/components/admin/AdminSearch";
import { AdminFilter } from "@/components/admin/AdminFilter";
import { AuditLogTable } from "@/components/admin/AuditLogTable";
import { useTimedLoading } from "@/lib/hooks/use-timed-loading";
import { LoadingButton } from "@/components/ui/LoadingIndicator";

const ACTOR_TYPE_OPTIONS = [
  { value: "ALL", label: "All Actors" },
  { value: "USER", label: "USER" },
  { value: "SYSTEM", label: "SYSTEM" },
  { value: "AI_PIPELINE", label: "AI_PIPELINE" },
];

export function AuditLogsClient({ initialData }) {
  const [data, setData] = useState(initialData);
  const [search, setSearch] = useState("");
  const [eventFilter, setEventFilter] = useState("");
  const [entityFilter, setEntityFilter] = useState("");
  const [actorType, setActorType] = useState("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const tableLoader = useTimedLoading({ allowSupersede: true });
  const [activeTrigger, setActiveTrigger] = useState(null);
  const reqSeqRef = useRef(0);
  const [error, setError] = useState(null);

  const eventOptions = [
    { value: "", label: "All Events" },
    ...(data?.facets?.events || []).map((ev) => ({ value: ev, label: ev })),
  ];

  const entityOptions = [
    { value: "", label: "All Entities" },
    ...(data?.facets?.entities || []).map((en) => ({ value: en, label: en })),
  ];

  const fetchLogs = async (overrides = {}, trigger = null) => {
    const seq = ++reqSeqRef.current;
    const nextSearch = overrides.search !== undefined ? overrides.search : search;
    const nextEvent = overrides.event !== undefined ? overrides.event : eventFilter;
    const nextEntity = overrides.entity !== undefined ? overrides.entity : entityFilter;
    const nextActorType = overrides.actorType !== undefined ? overrides.actorType : actorType;
    const nextDateFrom = overrides.dateFrom !== undefined ? overrides.dateFrom : dateFrom;
    const nextDateTo = overrides.dateTo !== undefined ? overrides.dateTo : dateTo;
    const nextPage = overrides.page !== undefined ? overrides.page : 1;

    setActiveTrigger(trigger);
    setError(null);
    try {
      const outcome = await tableLoader.run(async () => {
        const params = new URLSearchParams({
          actorType: nextActorType,
          page: String(nextPage),
          limit: "25",
        });
        if (nextSearch.trim()) params.set("search", nextSearch.trim());
        if (nextEvent) params.set("event", nextEvent);
        if (nextEntity) params.set("entity", nextEntity);
        if (nextDateFrom) params.set("dateFrom", nextDateFrom);
        if (nextDateTo) params.set("dateTo", nextDateTo);

        const res = await fetch(`/api/admin/audit-logs?${params.toString()}`);
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || "Failed to load audit logs.");
        return json;
      });
      if (!outcome || seq !== reqSeqRef.current) return;
      setData(outcome.data);
    } catch (err) {
      if (seq === reqSeqRef.current) {
        setError(err instanceof Error ? err.message : "Failed to load audit logs.");
      }
    } finally {
      if (seq === reqSeqRef.current) {
        setActiveTrigger(null);
      }
    }
  };

  return (
    <div className="space-y-4">
      <div className="p-4 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <AdminSearch
            value={search}
            onChange={(val) => {
              setSearch(val);
              if (!val) fetchLogs({ search: "", page: 1 });
            }}
            onSubmit={() => fetchLogs({ page: 1 })}
            placeholder="Search event, entity, entity ID, or actor email..."
            ariaLabel="Search audit logs"
          />

          <AdminFilter
            id="audit-actor-filter"
            label="Actor"
            value={actorType}
            options={ACTOR_TYPE_OPTIONS}
            onChange={(val) => {
              setActorType(val);
              fetchLogs({ actorType: val, page: 1 });
            }}
          />

          <AdminFilter
            id="audit-event-filter"
            label="Event"
            value={eventFilter}
            options={eventOptions}
            onChange={(val) => {
              setEventFilter(val);
              fetchLogs({ event: val, page: 1 });
            }}
          />

          <AdminFilter
            id="audit-entity-filter"
            label="Entity"
            value={entityFilter}
            options={entityOptions}
            onChange={(val) => {
              setEntityFilter(val);
              fetchLogs({ entity: val, page: 1 });
            }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="flex items-center gap-2 text-[#B9BBAF]">
            <span>From</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] text-xs"
            />
          </label>
          <label className="flex items-center gap-2 text-[#B9BBAF]">
            <span>To</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] text-xs"
            />
          </label>

          <LoadingButton
            type="button"
            phase={activeTrigger === "apply" ? tableLoader.phase : "idle"}
            loadingText="Applying..."
            stillProcessingText="Still loading..."
            spinnerClassName="w-3.5 h-3.5"
            contentClassName="inline-flex items-center justify-center gap-1.5"
            disabled={tableLoader.isPending}
            onClick={() => fetchLogs({ page: 1 }, "apply")}
            className="px-3.5 py-1.5 rounded-lg bg-[#788766] hover:bg-[#899A75] text-xs font-medium text-[#151814] cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <span>Apply Filters</span>
          </LoadingButton>

          <LoadingButton
            type="button"
            phase={activeTrigger === "reset" ? tableLoader.phase : "idle"}
            loadingText="Resetting..."
            stillProcessingText="Still loading..."
            spinnerClassName="w-3.5 h-3.5"
            contentClassName="inline-flex items-center justify-center gap-1.5"
            disabled={tableLoader.isPending}
            onClick={() => {
              setSearch("");
              setEventFilter("");
              setEntityFilter("");
              setActorType("ALL");
              setDateFrom("");
              setDateTo("");
              fetchLogs(
                {
                  search: "",
                  event: "",
                  entity: "",
                  actorType: "ALL",
                  dateFrom: "",
                  dateTo: "",
                  page: 1,
                },
                "reset"
              );
            }}
            className="px-3 py-1.5 rounded-lg bg-[#1C211C] hover:bg-[#2D332C] border border-[#454D3E] text-xs text-[#B9BBAF] cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <span>Reset</span>
          </LoadingButton>
        </div>
      </div>

      <AuditLogTable
        logs={data?.logs || []}
        total={data?.total || 0}
        page={data?.page || 1}
        totalPages={data?.totalPages || 1}
        loading={tableLoader.isPending}
        loadingPhase={tableLoader.phase}
        error={error}
        onPageChange={(nextPage) => fetchLogs({ page: nextPage })}
        onRetry={() => fetchLogs({ page: data?.page || 1 })}
      />
    </div>
  );
}
