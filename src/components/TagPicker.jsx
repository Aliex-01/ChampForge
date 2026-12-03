import { useState } from 'react';
import { useLang } from '../lib/i18n';

const QUICK_SET_TAGS = ['Reg M-D', 'Reg M-C', 'Trick Room', 'Tailwind', 'Support', 'Sweeper'];

/**
 * Selector de múltiples etiquetas: botones rápidos + pills eliminables + input libre.
 * Reutilizado al guardar/importar/editar sets en Mis Sets y el Constructor.
 */
export function TagPicker({ tags, onChange, quickTags = QUICK_SET_TAGS }) {
  const { t } = useLang();
  const [draft, setDraft] = useState('');

  const toggle = (tg) => {
    onChange(tags.includes(tg) ? tags.filter((x) => x !== tg) : [...tags, tg]);
  };

  const addDraft = () => {
    const v = draft.trim();
    if (!v) return;
    if (!tags.includes(v)) onChange([...tags, v]);
    setDraft('');
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {quickTags.map((tg) => {
          const active = tags.includes(tg);
          return (
            <button
              key={tg}
              type="button"
              onClick={() => toggle(tg)}
              className={`px-2 py-0.5 rounded text-[11px] border transition-colors cursor-pointer ${
                active
                  ? 'bg-sky-500/20 text-sky-300 border-sky-400/60'
                  : 'bg-poke-dark/50 text-gray-400 border-poke-accent/40 hover:text-gray-200'
              }`}
            >
              {tg}
            </button>
          );
        })}
      </div>

      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {tags.map((tg) => (
            <span
              key={tg}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] bg-poke-pink/15 text-rose-200 border border-poke-pink/40"
            >
              {tg}
              <button
                type="button"
                onClick={() => onChange(tags.filter((x) => x !== tg))}
                className="text-rose-300 hover:text-white leading-none cursor-pointer"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="flex gap-1.5">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addDraft();
            }
          }}
          placeholder={t('Añadir etiqueta personalizada…')}
          className="input-field flex-1 text-xs py-1.5"
        />
        <button
          type="button"
          onClick={addDraft}
          className="px-3 py-1.5 rounded-lg bg-poke-accent hover:bg-poke-accent/80 text-white text-xs font-semibold cursor-pointer"
        >
          +
        </button>
      </div>
    </div>
  );
}
