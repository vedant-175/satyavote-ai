"use client";

export function AdminFilter({ id, label, value, onChange, options = [] }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      {label && (
        <label htmlFor={id} className="text-[#B9BBAF] font-medium whitespace-nowrap">
          {label}
        </label>
      )}
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="px-2.5 py-2 rounded-lg bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] text-xs focus:outline-none focus:border-[#788766] cursor-pointer"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}
