import { resolvePrintLogoUrls } from './printHeaderHelper';
import { waitForPrintImages } from './printReady';

export type PacketFormKey = 'form1' | 'form2' | 'form3';

export interface PrintPatientPacketOptions {
  patientIds: number[];
  forms?: PacketFormKey[];
  biteId?: number | null;
}

/**
 * Fetches a single combined HTML print packet (Form 1, Form 2, Form 3)
 * for one or multiple patients and triggers a single browser print dialog
 * via a hidden iframe (works for both physical printers and Save as PDF).
 */
export async function printPatientPacket({
  patientIds,
  forms = ['form1', 'form2', 'form3'],
  biteId = null,
}: PrintPatientPacketOptions): Promise<void> {
  if (!patientIds.length) {
    throw new Error('Select at least one patient to print.');
  }

  const token = localStorage.getItem('authToken') || '';
  const apiBase =
    import.meta.env.VITE_API_URL ||
    import.meta.env.VITE_API_BASE_URL ||
    'http://localhost:8000/api';

  const response = await fetch(`${apiBase}/print/patients/packet`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'text/html',
    },
    body: JSON.stringify({
      patient_ids: patientIds,
      forms,
      ...(biteId && patientIds.length === 1 ? { bite_id: biteId } : {}),
    }),
  });

  if (!response.ok) {
    let message = `Failed to build print packet (HTTP ${response.status})`;
    try {
      const errJson = await response.json();
      if (errJson?.message) message = errJson.message;
    } catch {
      // Non-JSON error response
    }
    throw new Error(message);
  }

  const html = resolvePrintLogoUrls(await response.text());

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';
  document.body.appendChild(iframe);

  const cleanup = () => {
    window.setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1000);
  };

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    cleanup();
    throw new Error('Unable to initialize print frame.');
  }

  doc.open();
  doc.write(html);
  doc.close();

  await new Promise<void>((resolve) => {
    const trigger = async () => {
      try {
        if (iframe.contentDocument) {
          await waitForPrintImages(iframe.contentDocument);
        }
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        cleanup();
        resolve();
      }
    };

    if (iframe.contentDocument?.readyState === 'complete') {
      void trigger();
    } else {
      iframe.onload = () => void trigger();
      window.setTimeout(() => void trigger(), 800);
    }
  });
}
