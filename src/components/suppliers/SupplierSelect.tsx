import { Plus } from 'lucide-react';
import { useState } from 'react';
import { t } from '../../i18n';
import { Button } from '../ui/primitives';
import { SupplierFormSheet, useSuppliers } from './SupplierParts';

/** Pick one of the shop's suppliers, or add a new one on the spot. Owner screens only. */
export function SupplierSelect({
  id,
  value,
  onChange,
  emptyLabel,
  disabled,
}: {
  id: string;
  value: string | null;
  onChange: (supplierId: string | null) => void;
  emptyLabel: string;
  disabled?: boolean;
}) {
  const suppliers = useSuppliers();
  const [adding, setAdding] = useState(false);
  return (
    <div className="flex gap-1.5">
      <select
        id={id}
        className="h-12 min-w-0 flex-1 rounded border border-line bg-card px-3 text-base disabled:opacity-60"
        value={value ?? ''}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value || null)}
      >
        <option value="">{emptyLabel}</option>
        {/* Keep the saved choice visible while the list is still loading. */}
        {value && !suppliers.data?.some((s) => s.id === value) && <option value={value}>…</option>}
        {suppliers.data?.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      <Button type="button" variant="secondary" aria-label={t('Add supplier')} icon={<Plus className="size-5" />} disabled={disabled} onClick={() => setAdding(true)} />
      {/* Submitting "Add supplier" must not also submit the form this picker sits in (React
          events bubble through portals). */}
      <div className="hidden" onSubmit={(e) => e.stopPropagation()}>
        <SupplierFormSheet open={adding} onClose={() => setAdding(false)} onSaved={(s) => onChange(s.id)} />
      </div>
    </div>
  );
}
