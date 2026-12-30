import { Search, X } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { api } from '../services/api';

export function SearchBox({ value, onSubmit, placeholder = 'Título, tema, autor o palabra clave' }: { value: string; onSubmit: (q: string) => void; placeholder?: string }) {
  const [query, setQuery] = useState(value);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const id = useId();
  useEffect(() => { setQuery(value); setOpen(false); setSuggestions([]); setActive(-1); }, [value]);
  useEffect(() => {
    if (!open || query.trim().length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => api.suggestions(query.trim(), controller.signal).then(result => {
      if (!controller.signal.aborted) { setSuggestions(result.suggestions); setActive(-1); }
    }).catch(() => { if (!controller.signal.aborted) setSuggestions([]); }), 130);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, open]);
  function close() { setOpen(false); setActive(-1); }
  function submit(q: string) { setQuery(q); close(); onSubmit(q.trim()); }
  const expanded = open && suggestions.length > 0;
  return <form className="search-form" role="search" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))close();}} onSubmit={e => {
    e.preventDefault(); submit(expanded && active >= 0 ? suggestions[active] ?? query : query);
  }}>
    <div className="search-field">
      <Search size={24}/>
      <input role="combobox" aria-expanded={expanded} aria-controls={id + '-options'} aria-autocomplete="list"
        aria-activedescendant={expanded && active >= 0 ? id + '-option-' + active : undefined}
        aria-label="Buscar investigaciones" value={query} maxLength={200} placeholder={placeholder}
        onFocus={() => setOpen(true)} onChange={e => { setQuery(e.target.value); setSuggestions([]); setActive(-1); setOpen(true); }}
        onKeyDown={e => {
          if (e.key === 'Escape') { e.preventDefault(); close(); }
          if (e.key === 'ArrowDown' && suggestions.length) { e.preventDefault(); setOpen(true); setActive(n => (n + 1) % suggestions.length); }
          if (e.key === 'ArrowUp' && suggestions.length) { e.preventDefault(); setOpen(true); setActive(n => n < 0 ? suggestions.length-1 : (n - 1 + suggestions.length) % suggestions.length); }
        }} />
      {query && <button type="button" className="icon-button" aria-label="Limpiar búsqueda" onClick={() => submit('')}><X size={19}/></button>}
      <button className="button primary search-submit" type="submit" aria-label="Buscar"><Search size={19}/><span>Buscar</span></button>
    </div>
    <ul id={id + '-options'} role="listbox" className="suggestions" hidden={!expanded}>
      {suggestions.map((s, i) => <li key={s} role="option" id={id + '-option-' + i} aria-selected={active === i}><button type="button" tabIndex={-1} onMouseDown={e => e.preventDefault()} onClick={() => submit(s)}><Search size={15}/>{s}</button></li>)}
    </ul>
  </form>;
}
