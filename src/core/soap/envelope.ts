import { XMLParser } from 'fast-xml-parser';

export type SoapVersion = '1.1' | '1.2';

const NS_11 = 'http://schemas.xmlsoap.org/soap/envelope/';
const NS_12 = 'http://www.w3.org/2003/05/soap-envelope';

export interface SoapFault {
  faultCode: string;
  faultString: string;
  detail?: string;
}

export type ParseResult =
  | { body: string; fault?: never }
  | { fault: SoapFault; body?: never };

// ---------------------------------------------------------------------------
// buildEnvelope
// ---------------------------------------------------------------------------

/**
 * Wraps `bodyXml` in a SOAP Envelope+Body element for the given version.
 * Returns the full XML string (with XML declaration).
 */
export function buildEnvelope(
  version: SoapVersion,
  bodyXml: string,
  _soapAction?: string,
): string {
  if (version === '1.1') {
    return (
      `<?xml version="1.0" encoding="utf-8"?>\n` +
      `<soap:Envelope xmlns:soap="${NS_11}">\n` +
      `  <soap:Body>\n` +
      `    ${bodyXml}\n` +
      `  </soap:Body>\n` +
      `</soap:Envelope>`
    );
  }

  return (
    `<?xml version="1.0" encoding="utf-8"?>\n` +
    `<soap12:Envelope xmlns:soap12="${NS_12}">\n` +
    `  <soap12:Body>\n` +
    `    ${bodyXml}\n` +
    `  </soap12:Body>\n` +
    `</soap12:Envelope>`
  );
}

// ---------------------------------------------------------------------------
// getHeaders
// ---------------------------------------------------------------------------

/**
 * Returns the HTTP headers required for a SOAP call.
 * SOAP 1.1: Content-Type `text/xml; charset=utf-8` + SOAPAction header.
 * SOAP 1.2: Content-Type `application/soap+xml; charset=utf-8; action="<soapAction>"`.
 */
export function getHeaders(
  version: SoapVersion,
  soapAction: string = '',
): Record<string, string> {
  if (version === '1.1') {
    return {
      'Content-Type': 'text/xml; charset=utf-8',
      SOAPAction: `"${soapAction}"`,
    };
  }

  const actionPart = soapAction ? `; action="${soapAction}"` : '';
  return {
    'Content-Type': `application/soap+xml; charset=utf-8${actionPart}`,
  };
}

// ---------------------------------------------------------------------------
// parseResponse
// ---------------------------------------------------------------------------

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  removeNSPrefix: true, // strip namespace prefixes so we can use plain names
});

/**
 * Parses a raw SOAP response XML string.
 * Returns `{ body }` with the serialised inner Body content on success,
 * or `{ fault }` when a SOAP Fault element is present.
 */
export function parseResponse(version: SoapVersion, xml: string): ParseResult {
  const doc = parser.parse(xml) as Record<string, unknown>;

  // The root element will be named "Envelope" (after NS prefix removal).
  // fast-xml-parser returns "" for a self-closing / empty element, so check
  // for the key's presence rather than its truthiness.
  const hasEnvelope =
    'Envelope' in doc || 'soap:Envelope' in doc || 'soap12:Envelope' in doc;

  if (!hasEnvelope) {
    return {
      fault: {
        faultCode: 'Client',
        faultString: 'Response is not a SOAP Envelope',
      },
    };
  }

  const envelopeRaw = doc['Envelope'] ?? doc['soap:Envelope'] ?? doc['soap12:Envelope'];
  // If it parsed as a non-object (e.g. empty string), treat it as an empty object
  const envelope: Record<string, unknown> =
    envelopeRaw != null && typeof envelopeRaw === 'object'
      ? (envelopeRaw as Record<string, unknown>)
      : {};

  const bodyContainer = (
    envelope['Body'] ??
    envelope['soap:Body'] ??
    envelope['soap12:Body']
  ) as Record<string, unknown> | undefined;

  if (!bodyContainer) {
    return {
      fault: {
        faultCode: 'Client',
        faultString: 'SOAP Envelope contains no Body element',
      },
    };
  }

  // --- Fault detection ---
  const faultNode = (bodyContainer['Fault'] ??
    bodyContainer['soap:Fault'] ??
    bodyContainer['soap12:Fault']) as Record<string, unknown> | undefined;

  if (faultNode) {
    if (version === '1.1') {
      return {
        fault: {
          faultCode: String(faultNode['faultcode'] ?? faultNode['faultCode'] ?? ''),
          faultString: String(faultNode['faultstring'] ?? faultNode['faultString'] ?? ''),
          detail: faultNode['detail'] != null ? String(faultNode['detail']) : undefined,
        },
      };
    }

    // SOAP 1.2
    const codeNode = faultNode['Code'] as Record<string, unknown> | undefined;
    const reasonNode = faultNode['Reason'] as Record<string, unknown> | undefined;
    const detailNode = faultNode['Detail'];

    const faultCode = codeNode ? String(codeNode['Value'] ?? '') : '';
    const faultString = reasonNode ? String(reasonNode['Text'] ?? '') : '';
    const detail = detailNode != null ? String(detailNode) : undefined;

    return { fault: { faultCode, faultString, detail } };
  }

  // --- Success: serialise the body content back to a string ---
  // We return the raw XML slice between <Body> tags as the body field.
  const bodyMatch = extractBodyContent(xml, version);
  return { body: bodyMatch };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Extracts the raw XML content inside the SOAP Body element via regex.
 * This preserves the original whitespace and child element markup.
 */
function extractBodyContent(xml: string, version: SoapVersion): string {
  // Match the opening Body tag (with any prefix) and capture everything until the closing tag
  const openTagPattern = version === '1.1'
    ? /<(?:soap(?:env)?:)?Body(?:\s[^>]*)?>([^]*?)<\/(?:soap(?:env)?:)?Body>/i
    : /<(?:soap12?:)?Body(?:\s[^>]*)?>([^]*?)<\/(?:soap12?:)?Body>/i;

  const match = xml.match(openTagPattern);
  return match ? match[1].trim() : '';
}
