import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import type { HealthcareProviderOption } from '../../types';

interface ProviderComboboxProps {
  id?: string;
  name?: string;
  value: string;
  options: HealthcareProviderOption[];
  disabled?: boolean;
  placeholder?: string;
  onChange: (nextValue: string) => void;
  style?: React.CSSProperties;
  'aria-invalid'?: boolean | 'true' | 'false';
  'aria-required'?: boolean | 'true' | 'false';
  'aria-describedby'?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
}

interface MenuPosition {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
  openAbove: boolean;
}

export default function ProviderCombobox({
  id,
  name,
  value,
  options,
  disabled = false,
  placeholder = 'Search or enter provider name...',
  onChange,
  style,
  'aria-invalid': ariaInvalid,
  'aria-required': ariaRequired,
  'aria-describedby': ariaDescribedBy,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
}: ProviderComboboxProps) {
  const uid = useId();
  const listboxId = `${uid}-listbox`;
  const [open, setOpen] = useState(false);
  const [filterActive, setFilterActive] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listboxRef = useRef<HTMLDivElement | null>(null);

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

  const updateMenuPosition = useCallback(() => {
    const container = containerRef.current;
    if (!container || typeof window === 'undefined') return;
    const rect = container.getBoundingClientRect();
    const viewportH = window.innerHeight;
    const viewportW = window.innerWidth;
    const gap = 4;
    const margin = 8;

    const width = Math.min(rect.width, viewportW - margin * 2);
    const left = Math.max(margin, Math.min(rect.left, viewportW - width - margin));
    const spaceBelow = viewportH - rect.bottom - gap - margin;
    const spaceAbove = rect.top - gap - margin;
    const openAbove = spaceBelow < 220 && spaceAbove > spaceBelow;
    const availableSpace = openAbove ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(110, Math.min(220, availableSpace));

    setMenuPos({
      top: openAbove ? undefined : rect.bottom + gap,
      bottom: openAbove ? viewportH - rect.top + gap : undefined,
      left,
      width,
      maxHeight,
      openAbove,
    });
  }, []);

  const openList = useCallback((resetFilter = false) => {
    if (disabled) return;
    if (resetFilter) setFilterActive(false);
    const muiModalRoot = containerRef.current?.closest<HTMLElement>('.MuiModal-root') ?? null;
    setPortalContainer(muiModalRoot || (typeof document !== 'undefined' ? document.body : null));
    updateMenuPosition();
    setOpen(true);
  }, [disabled, updateMenuPosition]);

  useEffect(() => {
    setHighlightIndex(0);
  }, [filteredOptions.length, open]);

  useLayoutEffect(() => {
    if (!open) return;
    updateMenuPosition();
    const handleReposition = () => updateMenuPosition();
    window.addEventListener('scroll', handleReposition, true);
    window.addEventListener('resize', handleReposition);
    return () => {
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('resize', handleReposition);
    };
  }, [open, updateMenuPosition]);

  useEffect(() => {
    if (!open) return;
    const activeEl = listboxRef.current?.querySelector<HTMLElement>(`[data-option-index="${highlightIndex}"]`);
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [highlightIndex, open]);

  useEffect(() => {
    if (!open) return;
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      const inContainer = containerRef.current?.contains(target);
      const inListbox = listboxRef.current?.contains(target);
      if (!inContainer && !inListbox) {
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
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        openList(false);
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
    } else if (e.key === 'Tab') {
      setOpen(false);
      setFilterActive(false);
    }
  };

  const activeDescendantId =
    open && filteredOptions[highlightIndex] ? `${uid}-opt-${highlightIndex}` : undefined;

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '100%' }}>
      <input
        ref={inputRef}
        id={id}
        className="fm-input"
        type="text"
        name={name}
        value={currentValue}
        disabled={disabled}
        autoComplete="off"
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={activeDescendantId}
        aria-invalid={ariaInvalid}
        aria-required={ariaRequired}
        aria-describedby={ariaDescribedBy}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        placeholder={placeholder}
        style={{
          width: '100%',
          boxSizing: 'border-box',
          paddingRight: disabled ? undefined : '54px',
          ...style,
        }}
        onFocus={() => {
          openList(true);
        }}
        onClick={() => {
          if (!open) openList(true);
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setFilterActive(true);
          if (!open) openList(false);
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
                openList(true);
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
              if (open) {
                setOpen(false);
                setFilterActive(false);
              } else {
                openList(true);
              }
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

      {open && !disabled && menuPos && portalContainer && createPortal(
        <div
          ref={listboxRef}
          id={listboxId}
          role="listbox"
          data-combobox-menu="true"
          style={{
            position: 'fixed',
            top: menuPos.top,
            bottom: menuPos.bottom,
            left: menuPos.left,
            width: menuPos.width,
            zIndex: 1650,
            background: 'var(--card-bg-solid, #ffffff)',
            border: '1px solid var(--card-border, #cbd5e1)',
            borderRadius: '12px',
            boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.14)',
            maxHeight: `${menuPos.maxHeight}px`,
            overflowY: 'auto',
            padding: '4px',
            boxSizing: 'border-box',
          }}
        >
          {filteredOptions.length === 0 ? (
            <div style={{ padding: '8px 10px', fontSize: '12px', color: 'var(--text-secondary, #64748b)' }}>
              {currentValue.trim()
                ? `Using custom provider name "${currentValue.trim()}"`
                : 'No staff providers listed yet — type any provider name.'}
            </div>
          ) : (
            filteredOptions.map((opt, idx) => {
              const isHighlighted = idx === highlightIndex;
              const isSelected = opt.name.toLowerCase() === currentValue.trim().toLowerCase();
              return (
                <button
                  key={`${opt.source}:${opt.name}`}
                  id={`${uid}-opt-${idx}`}
                  data-option-index={idx}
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
                    color: isHighlighted ? '#0f172a' : 'var(--text-primary, #0f172a)',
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
        </div>,
        portalContainer
      )}
    </div>
  );
}

// Marker so FormField can detect ProviderCombobox as a single labeled form control
(ProviderCombobox as unknown as { isFormControl?: boolean }).isFormControl = true;
