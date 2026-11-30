import { MESSAGE_TYPES, RENDERERS, type CategoryCount, type ReportFilter } from '../../core/reports/report';

interface Option {
  id: string;
  label: string;
  checked: boolean;
  count?: number;
}

function Group({
  title,
  options,
  onToggle,
  onAll,
}: {
  title: string;
  options: Option[];
  onToggle: (id: string) => void;
  onAll: (on: boolean) => void;
}) {
  const on = options.filter((o) => o.checked).length;
  const all = on === options.length;
  return (
    <fieldset className="rp-group">
      <legend>{title}</legend>
      <div className="rp-options">
        <label className="rp-option">
          <input
            type="checkbox"
            checked={all}
            ref={(el) => {
              if (el) el.indeterminate = on > 0 && !all;
            }}
            onChange={() => onAll(!all)}
          />
          All
        </label>
        {options.map((o) => (
          <label key={o.id} className="rp-option">
            <input type="checkbox" checked={o.checked} onChange={() => onToggle(o.id)} />
            {o.label}
            {o.count !== undefined && <span className="rp-option-count">{o.count}</span>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function toggled<T extends string>(order: readonly { id: T }[], selected: T[], id: string): T[] {
  return order.map((o) => o.id).filter((x) => (x === id ? !selected.includes(x) : selected.includes(x)));
}

export function ReportFilterPanel({
  filter,
  categories,
  onChange,
}: {
  filter: ReportFilter;
  categories: CategoryCount[] | null;
  onChange: (next: ReportFilter) => void;
}) {
  const ids = categories?.map((c) => c.id) ?? [];
  return (
    <div className="rp-settings">
      <Group
        title="Renderers"
        options={RENDERERS.map((r) => ({ id: r.id, label: r.label, checked: filter.renderers.includes(r.id) }))}
        onToggle={(id) => onChange({ ...filter, renderers: toggled(RENDERERS, filter.renderers, id) })}
        onAll={(on) => onChange({ ...filter, renderers: on ? RENDERERS.map((r) => r.id) : [] })}
      />
      <Group
        title="Message types"
        options={MESSAGE_TYPES.map((t) => ({ id: t.id, label: t.label, checked: filter.types.includes(t.id) }))}
        onToggle={(id) => onChange({ ...filter, types: toggled(MESSAGE_TYPES, filter.types, id) })}
        onAll={(on) => onChange({ ...filter, types: on ? MESSAGE_TYPES.map((t) => t.id) : [] })}
      />
      {categories && categories.length > 0 ? (
        <Group
          title="Categories"
          options={categories.map((c) => ({ id: c.id, label: c.label, checked: !filter.hiddenCategories.includes(c.id), count: c.count }))}
          onToggle={(id) =>
            onChange({
              ...filter,
              hiddenCategories: filter.hiddenCategories.includes(id)
                ? filter.hiddenCategories.filter((x) => x !== id)
                : [...filter.hiddenCategories, id],
            })
          }
          onAll={(on) =>
            onChange({
              ...filter,
              hiddenCategories: on
                ? filter.hiddenCategories.filter((x) => !ids.includes(x))
                : [...filter.hiddenCategories.filter((x) => !ids.includes(x)), ...ids],
            })
          }
        />
      ) : (
        <fieldset className="rp-group">
          <legend>Categories</legend>
          <span className="rp-quiet">{categories ? 'This report has no messages.' : 'Open a report to choose which kinds of message to show.'}</span>
        </fieldset>
      )}
    </div>
  );
}
