import { Button, CircularProgress } from '@mui/material';
import { Visibility } from '@mui/icons-material';
import PatientDetailsModal from '../../../patients/components/PatientDetailsModal';
import type { Patient } from '../../../patients/types';
import api from '../../../../shared/services/api';
import { useEffect, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, CircleMarker, useMap } from 'react-leaflet';
import MarkerClusterGroup from 'react-leaflet-cluster';
import { Icon, LatLngBounds, divIcon, point } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { BiteMapCase } from '../../types/biteCase.types';
import { BiteMapRoot } from './BiteMap.styles';

// Fix Leaflet default icon issue with Vite
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

delete (Icon.Default.prototype as any)._getIconUrl;
Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
});

interface Props {
  cases: BiteMapCase[];
  mapCenter?: { latitude: number; longitude: number } | null;
  mapZoom?: number;
  viewMode?: 'pins' | 'heatmap';
  onMarkerClick?: (caseData: BiteMapCase) => void;
}

// Component to handle map center and zoom
function MapViewController({ cases, mapCenter, mapZoom }: { cases: BiteMapCase[]; mapCenter?: { latitude: number; longitude: number} | null; mapZoom?: number }) {
  const map = useMap();

  useEffect(() => {
    // If clinic center is provided, use it
    if (mapCenter) {
      map.setView([mapCenter.latitude, mapCenter.longitude], mapZoom || 13);
    } else if (cases.length > 0) {
      // Otherwise, fit bounds to show all cases
      const bounds = new LatLngBounds(
        cases.map(c => [c.latitude, c.longitude])
      );
      map.fitBounds(bounds, { padding: [50, 50] });
    }
  }, [cases, mapCenter, mapZoom, map]);

  useEffect(() => {
    const handleExpandCluster = () => {
      if (cases.length > 0) {
        const target = cases[0];
        map.setView([target.latitude, target.longitude], 16, { animate: true });
      }
    };
    window.addEventListener('abtc:bitemap-show-pins-popup', handleExpandCluster);
    return () => window.removeEventListener('abtc:bitemap-show-pins-popup', handleExpandCluster);
  }, [cases, map]);

  return null;
}

// Severity-based marker colors
function getSeverityColor(severity: string): string {
  switch (severity) {
    case 'severe': return '#ef4444'; // red - Category III
    case 'moderate': return '#f59e0b'; // orange - Category II
    case 'minor': return '#10b981'; // green - Category I
    default: return '#6b7280'; // gray
  }
}

// Create custom colored marker icon
function createCustomIcon(severity: string) {
  const color = getSeverityColor(severity);
  
  return divIcon({
    className: 'custom-marker-icon',
    html: `
      <div data-tour="bite-map-marker" style="
        position: relative;
        width: 25px;
        height: 25px;
      ">
        <div style="
          background-color: ${color};
          width: 25px;
          height: 25px;
          border-radius: 50% 50% 50% 0;
          transform: rotate(-45deg);
          border: 3px solid white;
          box-shadow: 0 3px 6px rgba(0,0,0,0.3);
        "></div>
        <div style="
          position: absolute;
          top: 4px;
          left: 7px;
          width: 11px;
          height: 11px;
          background-color: white;
          border-radius: 50%;
          transform: rotate(45deg);
        "></div>
      </div>
    `,
    iconSize: [25, 25],
    iconAnchor: [12, 24],
    popupAnchor: [0, -24],
  });
}

function getClusterCategoryCounts(cluster: any) {
  const count = cluster.getChildCount();
  const markers = cluster.getAllChildMarkers();

  let cat3 = 0; // severe (Category III - red)
  let cat2 = 0; // moderate (Category II - orange)
  let cat1 = 0; // minor (Category I - green)

  markers.forEach((m: any) => {
    const sev = m._caseData?.severity || m.options?.alt || m.options?.title;
    if (sev === 'severe') cat3++;
    else if (sev === 'moderate') cat2++;
    else if (sev === 'minor') cat1++;
    else cat2++;
  });

  return { count, cat3, cat2, cat1 };
}

function buildClusterTooltipHtml(cluster: any): string {
  const { count, cat3, cat2, cat1 } = getClusterCategoryCounts(cluster);
  const rows: string[] = [];

  if (cat3 > 0) {
    rows.push(`
      <div class="bite-cluster-tooltip__row">
        <span class="bite-cluster-tooltip__label">
          <span class="bite-cluster-tooltip__dot" style="background:#ef4444;"></span>
          <span>Category III (Severe)</span>
        </span>
        <span class="bite-cluster-tooltip__count" style="background:rgba(239,68,68,0.12);color:#dc2626;">${cat3}</span>
      </div>
    `);
  }
  if (cat2 > 0) {
    rows.push(`
      <div class="bite-cluster-tooltip__row">
        <span class="bite-cluster-tooltip__label">
          <span class="bite-cluster-tooltip__dot" style="background:#f59e0b;"></span>
          <span>Category II (Moderate)</span>
        </span>
        <span class="bite-cluster-tooltip__count" style="background:rgba(245,158,11,0.14);color:#d97706;">${cat2}</span>
      </div>
    `);
  }
  if (cat1 > 0) {
    rows.push(`
      <div class="bite-cluster-tooltip__row">
        <span class="bite-cluster-tooltip__label">
          <span class="bite-cluster-tooltip__dot" style="background:#10b981;"></span>
          <span>Category I (Minor)</span>
        </span>
        <span class="bite-cluster-tooltip__count" style="background:rgba(16,185,129,0.14);color:#059669;">${cat1}</span>
      </div>
    `);
  }

  return `
    <div class="bite-cluster-tooltip__card">
      <div class="bite-cluster-tooltip__header">
        <span class="bite-cluster-tooltip__title">Area Cluster</span>
        <span class="bite-cluster-tooltip__badge">${count} ${count === 1 ? 'Case' : 'Cases'}</span>
      </div>
      <div class="bite-cluster-tooltip__list">
        ${rows.join('')}
      </div>
      <div class="bite-cluster-tooltip__footer">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg>
        <span>Click to zoom in</span>
      </div>
    </div>
  `;
}

// Custom cluster icon with multi-category segmented donut ring
const createClusterCustomIcon = (cluster: any) => {
  const { count, cat3, cat2, cat1 } = getClusterCategoryCounts(cluster);

  const total = cat3 + cat2 + cat1 || count || 1;
  const p3 = (cat3 / total) * 100;
  const p2 = (cat2 / total) * 100;

  // Build conic-gradient CSS based on actual category proportions in this cluster
  let ringBackground = '';
  if (cat3 > 0 && cat2 === 0 && cat1 === 0) {
    ringBackground = '#ef4444'; // 100% Category III
  } else if (cat2 > 0 && cat3 === 0 && cat1 === 0) {
    ringBackground = '#f59e0b'; // 100% Category II
  } else if (cat1 > 0 && cat3 === 0 && cat2 === 0) {
    ringBackground = '#10b981'; // 100% Category I
  } else {
    // Multi-category segmented gradient ring
    const stops: string[] = [];
    let current = 0;
    if (cat3 > 0) {
      const next = current + p3;
      stops.push(`#ef4444 ${current.toFixed(1)}% ${next.toFixed(1)}%`);
      current = next;
    }
    if (cat2 > 0) {
      const next = current + p2;
      stops.push(`#f59e0b ${current.toFixed(1)}% ${next.toFixed(1)}%`);
      current = next;
    }
    if (cat1 > 0) {
      stops.push(`#10b981 ${current.toFixed(1)}% 100%`);
    }
    ringBackground = `conic-gradient(${stops.join(', ')})`;
  }

  return divIcon({
    html: `
      <div 
        data-tour="bite-map-cluster" data-walkthrough="bitemap-cluster"
        style="
          width: 42px;
          height: 42px;
          border-radius: 50%;
          background: ${ringBackground};
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 4px 10px rgba(0,0,0,0.3);
          cursor: pointer;
          transition: transform 0.15s ease;
        "
        onmouseover="this.style.transform='scale(1.1)'"
        onmouseout="this.style.transform='scale(1)'"
      >
        <div style="
          width: 28px;
          height: 28px;
          border-radius: 50%;
          background: #ffffff;
          display: flex;
          align-items: center;
          justify-content: center;
          color: #0f172a;
          font-weight: 800;
          font-size: 13px;
          box-shadow: inset 0 1px 2px rgba(0,0,0,0.15);
        ">${count}</div>
      </div>
    `,
    className: 'custom-cluster-icon',
    iconSize: point(42, 42, true),
    iconAnchor: [21, 21],
  });
};

export default function BiteMap({ cases, mapCenter, mapZoom, viewMode = 'pins', onMarkerClick }: Props) {
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [loadingCaseId, setLoadingCaseId] = useState<number | null>(null);

  const handleViewDetails = async (caseData: BiteMapCase) => {
    if (loadingCaseId !== null) return;
    setLoadingCaseId(caseData.bite_id);
    try {
      if (caseData.patient_id) {
        const res = await api.get(`/patients/${caseData.patient_id}`);
        setSelectedPatient(res.data || ({ patient_id: caseData.patient_id } as Patient));
      } else {
        const res = await api.get(`/cases/${caseData.bite_id}/map-details`);
        const patient = res.data?.patient;
        const patientId = Number(patient?.patient_id || res.data?.incident?.patient_id);
        if (patient) {
          setSelectedPatient(patient);
        } else if (patientId) {
          const pRes = await api.get(`/patients/${patientId}`);
          setSelectedPatient(pRes.data || ({ patient_id: patientId } as Patient));
        }
      }
    } catch (err) {
      console.error('Failed to load patient details:', err);
    } finally {
      setLoadingCaseId(null);
    }
  };
  const firstMarkerRef = useRef<any>(null);
  const closePopupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pinnedLayerRef = useRef<any>(null);
  const reopeningPinnedRef = useRef(false);

  const cancelPopupClose = () => {
    if (closePopupTimerRef.current) {
      clearTimeout(closePopupTimerRef.current);
      closePopupTimerRef.current = null;
    }
  };

  const schedulePopupClose = (layer: any, delayMs = 200) => {
    if (pinnedLayerRef.current === layer) return;
    cancelPopupClose();
    closePopupTimerRef.current = setTimeout(() => {
      if (pinnedLayerRef.current !== layer) {
        layer?.closePopup?.();
      }
      closePopupTimerRef.current = null;
    }, delayMs);
  };

  const createHoverPopupHandlers = (onClickCallback?: () => void) => ({
    mouseover: (e: any) => {
      if (pinnedLayerRef.current && pinnedLayerRef.current !== e.target) return;
      cancelPopupClose();
      e.target.openPopup();
    },
    mouseout: (e: any) => {
      schedulePopupClose(e.target, 200);
    },
    click: (e: any) => {
      cancelPopupClose();
      const layer = e.target;
      if (pinnedLayerRef.current === layer) {
        pinnedLayerRef.current = null;
        layer.closePopup();
      } else {
        pinnedLayerRef.current = layer;
        reopeningPinnedRef.current = true;
        setTimeout(() => {
          reopeningPinnedRef.current = false;
          if (pinnedLayerRef.current === layer && !layer.isPopupOpen?.()) {
            layer.openPopup();
          }
        }, 0);
      }
      onClickCallback?.();
    },
    popupopen: (e: any) => {
      const popupEl = e.popup?.getElement?.() as HTMLElement | undefined;
      if (!popupEl) return;
      const onEnter = () => cancelPopupClose();
      const onLeave = () => schedulePopupClose(e.target, 150);
      (e.popup as any)._hoverCleanup?.();
      popupEl.addEventListener('mouseenter', onEnter);
      popupEl.addEventListener('mouseleave', onLeave);
      (e.popup as any)._hoverCleanup = () => {
        popupEl.removeEventListener('mouseenter', onEnter);
        popupEl.removeEventListener('mouseleave', onLeave);
      };
    },
    popupclose: (e: any) => {
      (e.popup as any)._hoverCleanup?.();
      delete (e.popup as any)._hoverCleanup;
      if (!reopeningPinnedRef.current && pinnedLayerRef.current === e.target) {
        pinnedLayerRef.current = null;
      }
    },
  });

  useEffect(() => {
    return () => cancelPopupClose();
  }, []);

  useEffect(() => {
    const handleOpenPopup = () => {
      setTimeout(() => {
        if (firstMarkerRef.current) {
          firstMarkerRef.current.openPopup();
        }
      }, 450);
    };
    window.addEventListener('abtc:bitemap-show-pins-popup', handleOpenPopup);
    return () => window.removeEventListener('abtc:bitemap-show-pins-popup', handleOpenPopup);
  }, []);

  const defaultCenter: [number, number] = mapCenter 
    ? [mapCenter.latitude, mapCenter.longitude]
    : [14.5995, 120.9842];
  const defaultZoomLevel = mapZoom || 12;

  return (
    <>
    <BiteMapRoot>
      <MapContainer
        center={defaultCenter}
        zoom={defaultZoomLevel}
        style={{ height: '100%', width: '100%' }}
      >
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        />
        
        <MapViewController cases={cases} mapCenter={mapCenter} mapZoom={mapZoom} />

        {viewMode === 'heatmap' ? (
          /* ── Heatmap Overlay Mode: Density Hotspots ── */
          <>
            {cases.map((c) => {
              const color = getSeverityColor(c.severity);
              return (
                <g key={`heat-${c.bite_id}`}>
                  {/* Outer density halo */}
                  <CircleMarker
                    center={[c.latitude, c.longitude]}
                    radius={35}
                    pathOptions={{
                      color: 'transparent',
                      fillColor: color,
                      fillOpacity: 0.25,
                    }}
                  />
                  {/* Mid density core */}
                  <CircleMarker
                    center={[c.latitude, c.longitude]}
                    radius={20}
                    pathOptions={{
                      color: 'transparent',
                      fillColor: color,
                      fillOpacity: 0.45,
                    }}
                  />
                  {/* High intensity hotspot center */}
                  <CircleMarker
                    center={[c.latitude, c.longitude]}
                    radius={8}
                    pathOptions={{
                      color: '#ffffff',
                      weight: 1.5,
                      fillColor: color,
                      fillOpacity: 0.9,
                    }}
                    eventHandlers={createHoverPopupHandlers()}
                  >
                    <Popup>
                      <div style={{ minWidth: 200 }}>
                        <h4 style={{ margin: '0 0 6px', fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#ef4444', display: 'inline-block', flexShrink: 0 }} />
                          <span>Exposure Hotspot: {c.barangay}, {c.municipality}</span>
                        </h4>
                        <p style={{ margin: 0, fontSize: 12, color: '#4b5563', lineHeight: 1.5 }}>
                          <strong>Patient:</strong> {c.patient_name}<br />
                          <strong>Place of Exposure:</strong> {c.barangay ? `${c.barangay}, ` : ''}{c.municipality}<br />
                          {c.patient_residence && (
                            <><strong>Patient Residence:</strong> {c.patient_residence}<br /></>
                          )}
                          <strong>Severity:</strong> <span style={{ color, fontWeight: 600 }}>{c.severity.toUpperCase()}</span><br />
                          <strong>Status:</strong> <span style={{ textTransform: 'capitalize', fontWeight: 600, color: c.status === 'active' ? '#f59e0b' : '#10b981' }}>{c.status}</span>
                        </p>
                      </div>
                    </Popup>
                  </CircleMarker>
                </g>
              );
            })}
          </>
        ) : (
          /* ── Pins & Clusters Mode ── */
          <MarkerClusterGroup
            chunkedLoading
            iconCreateFunction={createClusterCustomIcon}
            onMouseOver={(e: any) => {
              const cluster = e.layer;
              if (!cluster) return;
              cluster
                .bindTooltip(buildClusterTooltipHtml(cluster), {
                  direction: 'top',
                  offset: [0, -22],
                  opacity: 1,
                  className: 'bite-cluster-tooltip',
                })
                .openTooltip();
            }}
            onMouseOut={(e: any) => {
              e.layer?.closeTooltip?.();
            }}
            onClick={(e: any) => {
              e.layer?.closeTooltip?.();
            }}
          >
            {cases.map((caseData, idx) => (
              <Marker
                key={caseData.bite_id}
                ref={(node) => {
                  if (idx === 0) {
                    firstMarkerRef.current = node;
                  }
                }}
                position={[caseData.latitude, caseData.longitude]}
                icon={createCustomIcon(caseData.severity)}
                alt={caseData.severity}
                eventHandlers={{
                  ...createHoverPopupHandlers(() => onMarkerClick?.(caseData)),
                  add: (e) => {
                    (e.target as any)._caseData = caseData;
                  },
                }}
              >
                <Popup>
                  <div style={{ minWidth: 220 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <h4 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>
                        {caseData.case_number}
                      </h4>
                      <span style={{
                        fontSize: 11,
                        fontWeight: 600,
                        padding: '2px 8px',
                        borderRadius: 10,
                        textTransform: 'capitalize',
                        backgroundColor: caseData.status === 'active' ? '#fef3c7' : '#d1fae5',
                        color: caseData.status === 'active' ? '#b45309' : '#047857',
                        border: `1px solid ${caseData.status === 'active' ? '#fde68a' : '#a7f3d0'}`
                      }}>
                        {caseData.status === 'active' ? '● Active PEP' : '✓ Completed'}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: '#4b5563', lineHeight: 1.5 }}>
                      <p style={{ margin: '3px 0' }}><strong>Patient:</strong> {caseData.patient_name}</p>
                      <p style={{ margin: '3px 0' }}><strong>Date of Exposure:</strong> {new Date(caseData.bite_date).toLocaleDateString()}</p>
                      <p style={{ margin: '3px 0' }}>
                        <strong>Place of Exposure:</strong>{' '}
                        <span style={{ color: '#1e40af', fontWeight: 600 }}>
                          {caseData.barangay ? `${caseData.barangay}, ` : ''}{caseData.municipality}
                        </span>
                      </p>
                      {caseData.patient_residence && (
                        <p style={{ margin: '3px 0', color: '#6b7280' }}>
                          <strong>Patient Residence:</strong> {caseData.patient_residence}
                        </p>
                      )}
                      <p style={{ margin: '3px 0' }}><strong>Animal:</strong> {({ dog: 'Dog', cat: 'Cat', other: 'Other' } as Record<string, string>)[caseData.animal_type?.toLowerCase()] || (caseData.animal_type && caseData.animal_type !== 'unknown' ? caseData.animal_type : 'Unknown')}</p>
                      <p style={{ margin: '3px 0' }}>
                        <strong>WHO Category:</strong>{' '}
                        <span style={{ 
                          color: getSeverityColor(caseData.severity),
                          fontWeight: 600,
                          textTransform: 'capitalize'
                        }}>
                          {caseData.severity === 'severe' ? 'Category III (Severe)' : 
                           caseData.severity === 'moderate' ? 'Category II (Moderate)' : 
                           caseData.severity === 'minor' ? 'Category I (Minor)' :
                           'Pending Assessment'}
                        </span>
                      </p>
                      <div style={{ display: 'flex', justifyContent: 'center', marginTop: 10 }}>
                        <Button
                          size="small"
                          variant="contained"
                          disabled={loadingCaseId === caseData.bite_id}
                          startIcon={
                            loadingCaseId === caseData.bite_id
                              ? <CircularProgress size={14} sx={{ color: '#ffffff' }} />
                              : <Visibility sx={{ fontSize: '15px !important' }} />
                          }
                          onClick={() => handleViewDetails(caseData)}
                          sx={{
                            bgcolor: '#059669',
                            color: '#ffffff',
                            fontSize: 12,
                            fontWeight: 600,
                            lineHeight: 1.3,
                            padding: '4px 12px',
                            minHeight: 'unset',
                            borderRadius: '6px',
                            textTransform: 'none',
                            boxShadow: 'none',
                            cursor: 'pointer',
                            '& .MuiButton-startIcon': {
                              marginRight: '6px',
                              marginLeft: 0,
                            },
                            '&:hover': {
                              bgcolor: '#047857',
                              boxShadow: '0 2px 4px rgba(5, 150, 105, 0.25)',
                            },
                            '&:focus-visible': {
                              outline: '2px solid #047857',
                              outlineOffset: '2px',
                              boxShadow: '0 0 0 3px rgba(16, 185, 129, 0.35)',
                            },
                          }}
                        >
                          View Details
                        </Button>
                      </div>
                    </div>
                  </div>
                </Popup>
              </Marker>
            ))}
          </MarkerClusterGroup>
        )}
      </MapContainer>
    </BiteMapRoot>
    <PatientDetailsModal
      open={Boolean(selectedPatient)}
      patient={selectedPatient}
      onClose={() => setSelectedPatient(null)}
    />
    </>
  );
}
