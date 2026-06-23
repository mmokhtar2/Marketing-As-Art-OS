"use client";

export default function CommentsPanel() {
  return (
    <div className="rounded-2xl border border-slate-700 bg-[#0b1124] px-5 py-5 flex flex-col gap-4 shadow-[0_0_50px_rgba(0,0,0,0.9)]">

      <p className="text-[11px] uppercase tracking-[0.22em] text-slate-300">
        Comments & Notes
      </p>

      <textarea
        className="min-h-[150px] w-full rounded-xl border border-slate-600 bg-[#111827] px-4 py-3 text-[13px] text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-400 shadow-[0_0_20px_rgba(0,0,0,0.6)]"
        placeholder="Add your comment here..."
      />

      <div className="flex justify-end">
        <button className="px-4 py-2 rounded-full bg-slate-800 text-[12px] text-white font-medium hover:bg-slate-700 shadow-[0_0_20px_rgba(0,0,0,0.6)]">
          Save Note
        </button>
      </div>

    </div>
  );
}
