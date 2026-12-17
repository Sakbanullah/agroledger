import { API_URL } from "@/lib/api";

"use client";

import { FormEvent, useState } from "react";

type AddDebtProps = {
  workerId: number;
  workerName: string;
  onClose: () => void;
  onSuccess: () => void;
};

function formatRupiah(value: string) {
  const numeric = value.replace(/\D/g, "");

  if (!numeric) return "";

  return new Intl.NumberFormat("id-ID").format(Number(numeric));
}

export default function AddDebt({
  workerId,
  workerName,
  onClose,
  onSuccess,
}: AddDebtProps) {
  const [amount, setAmount] = useState("");
  const [transactionDate, setTransactionDate] = useState(
    new Date().toISOString().split("T")[0],
  );
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const numericAmount = Number(amount.replace(/\D/g, ""));

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!numericAmount || numericAmount <= 0) {
      setError("Nominal kasbon harus lebih dari Rp0.");
      return;
    }

    if (!transactionDate) {
      setError("Tanggal transaksi wajib diisi.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const response = await fetch(`${API_URL}/credit/debt`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          personId: workerId,
          amount: numericAmount,
          transactionDate: new Date(
            `${transactionDate}T00:00:00`,
          ).toISOString(),
          ...(description.trim() && {
            description: description.trim(),
          }),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data?.message || "Gagal menambahkan kasbon.");
      }

      onSuccess();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal menambahkan kasbon.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/20 p-4 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !loading) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-[480px] overflow-hidden rounded-[16px] border border-border bg-surface shadow-[0_20px_60px_rgba(23,34,27,0.14)]">
        {/* Header */}
        <div className="border-b border-border px-5 py-4 sm:px-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-text-muted">
                Kasbon
              </p>

              <h2 className="mt-1 text-[18px] font-semibold tracking-[-0.02em] text-text-primary">
                Tambah Kasbon
              </h2>

              <p className="mt-1 text-[12px] leading-5 text-text-secondary">
                Tambahkan kasbon untuk{" "}
                <span className="font-medium text-text-primary">
                  {workerName}
                </span>
                .
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              aria-label="Tutup"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] text-[20px] leading-none text-text-muted transition hover:bg-surface-soft hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              ×
            </button>
          </div>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit}>
          <div className="space-y-5 px-5 py-5 sm:px-6">
            {/* Worker */}
            <div>
              <label className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.08em] text-text-secondary">
                Worker
              </label>

              <div className="flex items-center gap-3 rounded-[10px] border border-border bg-surface-soft px-3 py-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] bg-surface-soft text-[12px] font-semibold text-success">
                  {workerName.charAt(0).toUpperCase()}
                </div>

                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-text-primary">
                    {workerName}
                  </p>

                  <p className="mt-0.5 text-[11px] text-text-muted">
                    Akun kasbon worker
                  </p>
                </div>
              </div>
            </div>

            {/* Amount */}
            <div>
              <label
                htmlFor="debt-amount"
                className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.08em] text-text-secondary"
              >
                Nominal Kasbon
              </label>

              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] font-medium text-text-muted">
                  Rp
                </span>

                <input
                  id="debt-amount"
                  type="text"
                  inputMode="numeric"
                  value={formatRupiah(amount)}
                  onChange={(event) => {
                    const numeric = event.target.value.replace(/\D/g, "");

                    setAmount(numeric);
                    setError("");
                  }}
                  placeholder="0"
                  disabled={loading}
                  autoFocus
                  className="h-12 w-full rounded-[10px] border border-border bg-surface pl-10 pr-3 text-[15px] font-semibold text-text-primary outline-none transition placeholder:text-text-muted focus:border-agro-primary focus:ring-2 focus:ring-agro-primary-soft disabled:cursor-not-allowed disabled:bg-surface-muted"
                />
              </div>

              <p className="mt-1.5 text-[10px] text-text-muted">
                Masukkan nominal kasbon dalam rupiah.
              </p>
            </div>

            {/* Date */}
            <div>
              <label
                htmlFor="debt-date"
                className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.08em] text-text-secondary"
              >
                Tanggal
              </label>

              <input
                id="debt-date"
                type="date"
                value={transactionDate}
                onChange={(event) => {
                  setTransactionDate(event.target.value);
                  setError("");
                }}
                disabled={loading}
                className="h-11 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-text-primary outline-none transition focus:border-agro-primary focus:ring-2 focus:ring-agro-primary-soft disabled:cursor-not-allowed disabled:bg-surface-muted"
              />
            </div>

            {/* Description */}
            <div>
              <label
                htmlFor="debt-description"
                className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.08em] text-text-secondary"
              >
                Keterangan
                <span className="ml-1 font-normal normal-case tracking-normal text-text-muted">
                  (opsional)
                </span>
              </label>

              <textarea
                id="debt-description"
                value={description}
                onChange={(event) => {
                  setDescription(event.target.value);
                  setError("");
                }}
                placeholder="Contoh: rokok, kebutuhan rumah, uang muka..."
                rows={3}
                disabled={loading}
                className="w-full resize-none rounded-[10px] border border-border bg-surface px-3 py-2.5 text-[13px] leading-5 text-text-primary outline-none transition placeholder:text-text-muted focus:border-agro-primary focus:ring-2 focus:ring-agro-primary-soft disabled:cursor-not-allowed disabled:bg-surface-muted"
              />
            </div>

            {/* Error */}
            {error && (
              <div className="flex items-start gap-2.5 rounded-[10px] border border-[#E8C8C3] bg-danger-soft px-3 py-3">
                <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-danger-soft text-[11px] font-bold text-danger">
                  !
                </div>

                <p className="text-[12px] leading-5 text-danger">{error}</p>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex flex-col-reverse gap-2 border-t border-border bg-surface-soft px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="h-10 rounded-[10px] border border-border bg-surface px-4 text-[12px] font-medium text-text-secondary transition hover:bg-surface-soft hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              Batal
            </button>

            <button
              type="submit"
              disabled={loading || numericAmount <= 0}
              className="h-10 rounded-[10px] bg-agro-primary px-5 text-[12px] font-semibold text-white transition hover:bg-agro-primary-dark disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? "Menyimpan..." : "Simpan Kasbon"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
