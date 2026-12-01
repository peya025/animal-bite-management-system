import React, { useEffect, useMemo, useRef, useState } from 'react';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import type { HealthcareProviderOption } from '../../types';

interface ProviderComboboxProps {
  name?: string;
  value: string;
  options: HealthcareProviderOption[];
  disabled?: boolean;
  placeholder?: string;
  onChange: (nextValue: string) => void;
  style?: React.CSSProperties;
}

export default function ProviderCombobox({
  name,
  value,
  options,
  disabled = false,
  placeholder = 'Search or enter provider name...',
  onChange,
  style,
}: ProviderComboboxProps) {
  const [open, setOpen] = useState(false);
  const [filterActive, setFilterActive] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const currentValue = value || '';

  const filteredOptions = useMemo(() => {
    const query = filterActive ? currentValue.trim().toLowerCase() : '';
    if (!query) return options;
    return options.filter(
      (opt) =>
        opt.name.toLowerCase().includes(query) ||
        (opt.role && opt.role.toLowerCase().replace(/_/g, ' ').includes(query))
    );
  }, [options, currentValue, filterActive]);

  useEffect(() => {
    setHighlightIndex(0);
  }, [filteredOptions.length, open]);

  useEffect(() => {
    if (!open) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
        setFilterActive(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [open]);

  const handleSelectOption = (selectedName: string) => {
    onChange(selectedName);
    setOpen(false);
    setFilterActive(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else if (filteredOptions.length > 0) {
        setHighlightIndex((prev) => (prev + 1) % filteredOptions.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (open && filteredOptions.length > 0) {
        setHighlightIndex((prev) => (prev - 1 + filteredOptions.length) % filteredOptions.length);
      }
    } else if (e.key === 'Enter' && open && filteredOptions[highlightIndex]) {
      e.preventDefault();
      handleSelectOption(filteredOptions[highlightIndex].name);
    } else if (e.key === 'Escape') {
      setOpen(false);
      setFilterActive(false);
    }
  };

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '100%' }}>
      <input
        ref={inputRef}
        className="fm-input"
        type="text"
        name={name}
        value={currentValue}
        disabled={disabled}
        autoComplete="off"
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        placeholder={placeholder}
        style={{
          width: '100%',
          boxSizing: 'border-box',
          paddingRight: disabled ? undefined : '54px',
          ...style,
        }}
        onFocus={() => {
          if (!disabled) {
            setOpen(true);
            setFilterActive(false);
          }
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setFilterActive(true);
          if (!open) setOpen(true);
        }}
        onKeyDown={handleKeyDown}
      />

      {!disabled && (
        <div
          style={{
            position: 'absolute',
            right: '10px',
            top: '50%',
            transform: 'translateY(-50%)',
            display: 'flex',
            alignItems: 'center',
            gap: '4px',
          }}
        >
          {currentValue.trim() !== '' && (
            <button
              type="button"
              aria-label="Clear provider name"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange('');
                setFilterActive(false);
                setOpen(true);
                inputRef.current?.focus();
              }}
              style={{
                border: 'none',
                background: 'transparent',
                color: '#94a3b8',
                cursor: 'pointer',
                fontSize: '15px',
                lineHeight: 1,
                padding: '2px 4px',
              }}
            >
              ×
            </button>
          )}
          <button
            type="button"
            aria-label="Toggle provider list"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setFilterActive(false);
              setOpen((prev) => !prev);
              inputRef.current?.focus();
            }}
            style={{
              border: 'none',
              background: 'transparent',
              color: '#64748b',
              cursor: 'pointer',
              fontSize: '11px',
              lineHeight: 1,
              padding: '2px 4px',
            }}
          >
            <ExpandMoreIcon
              sx={{
                fontSize: 18,
                display: 'block',
                transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
                transition: 'transform 0.15s',
              }}
            />
          </button>
        </div>
      )}

      {open && !disabled && (
        <div
          role="listbox"
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            zIndex: 50,
            background: '#ffffff',
            border: '1px solid #cbd5e1',
            borderRadius: '12px',
            boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.12)',
            maxHeight: '220px',
            overflowY: 'auto',
            padding: '4px',
          }}
        >
          {filteredOptions.length === 0 ? (
            <div style={{ padding: '8px 10px', fontSize: '12px', color: '#64748b' }}>
              {currentValue.trim()
                ? `Using custom provider name "${currentValue.trim()}"`
                : 'No providers listed yet — type any provider name.'}
            </div>
          ) : (
            filteredOptions.map((opt, idx) => {
              const isHighlighted = idx === highlightIndex;
              const isSelected = opt.name.toLowerCase() === currentValue.trim().toLowerCase();
              return (
                <button
                  key={`${opt.source}:${opt.name}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setHighlightIndex(idx)}
                  onClick={() => handleSelectOption(opt.name)}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    padding: '7px 10px',
                    border: 'none',
                    borderRadius: '8px',
                    background: isHighlighted ? '#ecfdf5' : isSelected ? '#f8fafc' : 'transparent',
                    color: '#0f172a',
                    fontSize: '13px',
                    fontWeight: isSelected ? 700 : 500,
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {opt.name}
                  </span>
                  <span
                    style={{
                      fontSize: '10.5px',
                      fontWeight: 600,
                      padding: '2px 7px',
                      borderRadius: '999px',
                      flexShrink: 0,
                      background: opt.source === 'account' ? '#e0f2fe' : '#dcfce7',
                      color: opt.source === 'account' ? '#0369a1' : '#166534',
                      textTransform: 'capitalize',
                    }}
                  >
                    {opt.source === 'account'
                      ? (opt.role ? opt.role.replace(/_/g, ' ') : 'Account')
                      : 'Clinic List'}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
